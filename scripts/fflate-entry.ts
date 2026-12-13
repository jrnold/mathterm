// The part of fflate mathterm bundles into the plugin (scripts/build-vendor.mts):
// zlib compression, as a PNG's image data is compressed, and its reverse.

import { unzlibSync, zlibSync } from 'fflate'

/** `data` compressed in zlib's format. */
export function zlib(data: Uint8Array): Uint8Array {
  return zlibSync(data, { level: 6 })
}

/**
 * zlib-compressed `data` as it was. Given `out`, inflated into it and never
 * past its length (what would not fit is dropped, or the call throws): a
 * bound on what a small input can grow to.
 */
export function unzlib(data: Uint8Array, out?: Uint8Array): Uint8Array {
  return out ? unzlibSync(data, { out }) : unzlibSync(data)
}
