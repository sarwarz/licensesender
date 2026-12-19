<?php

namespace LicenseSender\Frontend;

use LicenseSender\Chat\Chat;
use LicenseSender\Core\Api;

defined( 'ABSPATH' ) || exit;

/**
 * Serves an activation guide (PDF) on the store's own address.
 *
 * The live chat assistant gives customers a link like
 *   https://your-store.com/?ls_guide=FILE.pdf&sig=SIGNATURE
 * so they never see the LicenseSender address. LicenseSender signs the file name with this
 * store's chat identity secret (known only to LicenseSender and this site), so the store only
 * serves files LicenseSender itself linked: it cannot be used to fetch anything else.
 */
class GuideProxy {

	/** Largest guide the store passes on (bytes). */
	const MAX_BYTES = 20 * MB_IN_BYTES;

	public static function init() {
		// Early: nothing else of the page is needed for a file.
		add_action( 'init', array( __CLASS__, 'maybe_serve' ), 5 );
		add_action( 'init', array( __CLASS__, 'announce' ), 6 );
	}

	/**
	 * After a plugin update, fetch the chat settings again: that request tells LicenseSender
	 * this store can serve guides, so the assistant starts using the store's address.
	 */
	public static function announce() {
		if ( get_option( 'ls_guide_proxy_version' ) === LICENSESENDER_VERSION ) {
			return;
		}

		update_option( 'ls_guide_proxy_version', LICENSESENDER_VERSION, false );
		Chat::forget_config();
	}

	public static function maybe_serve() {
		if ( ! isset( $_GET['ls_guide'] ) ) { // phpcs:ignore WordPress.Security.NonceVerification.Recommended -- signed link, checked below.
			return;
		}

		// phpcs:disable WordPress.Security.NonceVerification.Recommended -- signed link, checked below.
		$file = isset( $_GET['ls_guide'] ) && is_string( $_GET['ls_guide'] ) ? sanitize_file_name( wp_unslash( $_GET['ls_guide'] ) ) : '';
		$sig  = isset( $_GET['sig'] ) && is_string( $_GET['sig'] ) ? strtolower( preg_replace( '/[^A-Fa-f0-9]/', '', wp_unslash( $_GET['sig'] ) ) ) : '';
		// phpcs:enable

		// One PDF file name, nothing that could point anywhere else.
		if ( ! preg_match( '/^[A-Za-z0-9._-]{1,180}\.pdf$/i', $file ) || strpos( $file, '..' ) !== false || strlen( $sig ) !== 64 ) {
			self::fail( 404 );
		}

		$config = Chat::widget_config();
		$secret = is_array( $config ) ? (string) ( $config['identity_secret'] ?? '' ) : '';
		if ( $secret === '' || ! hash_equals( hash_hmac( 'sha256', 'guide|' . $file, $secret ), $sig ) ) {
			self::fail( 403 );
		}

		// Always this store's own LicenseSender server (set by the store's admin) and the guides folder.
		$response = wp_remote_get(
			Api::panel_url( 'storage/activation-guides/' . rawurlencode( $file ) ),
			array(
				'timeout'             => 30,
				'redirection'         => 2,
				'limit_response_size' => self::MAX_BYTES,
			)
		);

		if ( is_wp_error( $response ) || (int) wp_remote_retrieve_response_code( $response ) !== 200 ) {
			self::fail( 404 );
		}

		$body = (string) wp_remote_retrieve_body( $response );
		// Only ever pass on a real PDF.
		if ( strncmp( $body, '%PDF-', 5 ) !== 0 ) {
			self::fail( 404 );
		}

		nocache_headers();
		status_header( 200 );
		header( 'Content-Type: application/pdf' );
		header( 'Content-Disposition: inline; filename="activation-guide.pdf"' );
		header( 'Content-Length: ' . strlen( $body ) );
		header( 'X-Content-Type-Options: nosniff' );
		header( 'X-Robots-Tag: noindex, nofollow' );

		echo $body; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- a PDF file.
		exit;
	}

	/** @param int $status HTTP status. */
	protected static function fail( $status ) {
		wp_die(
			esc_html__( 'This guide link is not valid any more. Please ask in the chat for a new one.', 'licensesender' ),
			esc_html__( 'Activation guide', 'licensesender' ),
			array( 'response' => (int) $status )
		);
	}
}
