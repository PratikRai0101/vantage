import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';

/** Bytes of a file Metro bundled with the app. Never a network request in a release build. */
export async function readBundledAsset(module: number): Promise<ArrayBuffer> {
  const asset = Asset.fromModule(module);
  await asset.downloadAsync();
  if (!asset.localUri) throw new Error(`Bundled asset ${asset.name} has no local file URI.`);
  const bytes = await new File(asset.localUri).bytes();
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}
