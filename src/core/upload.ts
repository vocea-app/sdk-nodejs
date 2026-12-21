/** Archivo para subir: Blob/File, bytes, o bytes con nombre y tipo. */
export type Upload =
  | Blob
  | File
  | Buffer
  | Uint8Array
  | { data: Blob | Buffer | Uint8Array; filename?: string; contentType?: string };

export interface ResolvedUpload {
  blob: Blob;
  filename: string;
}

function isBlob(v: unknown): v is Blob {
  return typeof Blob !== "undefined" && v instanceof Blob;
}

function bytesToBlob(bytes: Uint8Array, contentType?: string): Blob {
  // Se copia a un ArrayBuffer propio: un Buffer puede ser una vista sobre un pool compartido.
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new Blob([copy], contentType ? { type: contentType } : undefined);
}

/**
 * Normaliza un `Upload`. Sin nombre se usa `defaultName` (Speech detecta el formato por los bytes,
 * así que el nombre da igual).
 */
export function resolveUpload(upload: Upload, defaultName = "audio"): ResolvedUpload {
  if (isBlob(upload)) {
    const name = (upload as { name?: unknown }).name;
    return { blob: upload, filename: typeof name === "string" && name ? name : defaultName };
  }
  if (upload instanceof Uint8Array) {
    return { blob: bytesToBlob(upload), filename: defaultName };
  }
  if (typeof upload === "object" && upload !== null && "data" in upload) {
    const { data, filename, contentType } = upload;
    let blob: Blob;
    if (isBlob(data)) {
      blob =
        contentType && data.type !== contentType
          ? data.slice(0, data.size, contentType)
          : data;
    } else if (data instanceof Uint8Array) {
      blob = bytesToBlob(data, contentType);
    } else {
      throw new TypeError("Upload.data debe ser Blob, Buffer o Uint8Array");
    }
    const inherited = (data as { name?: unknown }).name;
    return {
      blob,
      filename:
        filename ?? (typeof inherited === "string" && inherited ? inherited : defaultName),
    };
  }
  throw new TypeError(
    "El archivo debe ser Blob, File, Buffer, Uint8Array o { data, filename?, contentType? }",
  );
}
