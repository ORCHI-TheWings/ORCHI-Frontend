import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';

import {type PickedFile, UPLOAD_LIMITS} from '@/data/upload';

export class PickError extends Error {}

const EXTENSION_TYPES: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  heic: 'image/heic',
  pdf: 'application/pdf',
};

function typeFromName(name: string): string | undefined {
  const extension = name.split('.').pop()?.toLowerCase() ?? '';
  return EXTENSION_TYPES[extension];
}

/** Some platforms leave the size out; read the file to learn it. */
async function sizeOf(uri: string, known: number | null | undefined) {
  if (known) return known;
  return (await (await fetch(uri)).blob()).size;
}

async function toImageFile(
  asset: ImagePicker.ImagePickerAsset,
  index: number,
): Promise<PickedFile> {
  const name = asset.fileName ?? `page-${index + 1}.jpg`;
  const contentType = asset.mimeType ?? typeFromName(name) ?? 'image/jpeg';
  if (!(UPLOAD_LIMITS.imageTypes as readonly string[]).includes(contentType)) {
    throw new PickError('JPEG·PNG·HEIC 사진만 올릴 수 있어요.');
  }
  const byteSize = await sizeOf(asset.uri, asset.fileSize);
  if (byteSize > UPLOAD_LIMITS.imageMaxBytes) {
    throw new PickError('사진 한 장은 15MB까지 올릴 수 있어요.');
  }
  return {uri: asset.uri, name, contentType, byteSize};
}

/** Photos from the library, in the order they were tapped. Empty when cancelled. */
export async function pickImages(remaining: number): Promise<PickedFile[]> {
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    throw new PickError('설정에서 사진 접근을 허용해 주세요.');
  }
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: true,
    orderedSelection: true,
    selectionLimit: remaining,
    quality: 1,
  });
  if (result.canceled) return [];
  return Promise.all(result.assets.slice(0, remaining).map(toImageFile));
}

/** One photo from the camera. Null when cancelled. */
export async function takePhoto(index: number): Promise<PickedFile | null> {
  const permission = await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) {
    throw new PickError('설정에서 카메라 사용을 허용해 주세요.');
  }
  const result = await ImagePicker.launchCameraAsync({
    mediaTypes: ['images'],
    quality: 1,
  });
  if (result.canceled || !result.assets[0]) return null;
  return toImageFile(result.assets[0], index);
}

/** One PDF. Null when cancelled. The 30-page limit is checked by the server. */
export async function pickPdf(): Promise<PickedFile | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: 'application/pdf',
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (result.canceled || !result.assets[0]) return null;
  const asset = result.assets[0];
  const contentType = asset.mimeType ?? typeFromName(asset.name);
  if (contentType !== 'application/pdf') {
    throw new PickError('PDF 파일만 올릴 수 있어요.');
  }
  const byteSize = await sizeOf(asset.uri, asset.size);
  if (byteSize > UPLOAD_LIMITS.pdfMaxBytes) {
    throw new PickError('PDF는 50MB까지 올릴 수 있어요.');
  }
  return {uri: asset.uri, name: asset.name, contentType, byteSize};
}
