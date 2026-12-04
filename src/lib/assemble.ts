import { Upload } from "@aws-sdk/lib-storage";
import { ListObjectsV2Command } from "@aws-sdk/client-s3";
import { Readable } from "stream";
import { bucket, deleteKey, getObjectBytes, getR2, pdfKey } from "./r2";

async function listPartKeys(id: string): Promise<string[]> {
  const prefix = `uploads/${id}/parts/`;
  const keys: string[] = [];
  let continuationToken: string | undefined;

  do {
    const listed = await getR2().send(
      new ListObjectsV2Command({
        Bucket: bucket(),
        Prefix: prefix,
        ContinuationToken: continuationToken,
      }),
    );
    for (const obj of listed.Contents ?? []) {
      if (obj.Key) keys.push(obj.Key);
    }
    continuationToken = listed.IsTruncated
      ? listed.NextContinuationToken
      : undefined;
  } while (continuationToken);

  return keys.sort();
}

export async function assemblePdfFromChunks(
  id: string,
  contentType: string,
  expectedBytes?: number,
  expectedParts?: number,
) {
  const partKeys = await listPartKeys(id);
  if (partKeys.length === 0) {
    throw new Error("No upload chunks found");
  }
  if (expectedParts && partKeys.length !== expectedParts) {
    throw new Error(
      `Incomplete upload: expected ${expectedParts} chunks, found ${partKeys.length}`,
    );
  }

  let assembledBytes = 0;

  async function* parts() {
    for (const key of partKeys) {
      const bytes = await getObjectBytes(key);
      if (!bytes || bytes.byteLength === 0) {
        throw new Error(`Missing chunk ${key}`);
      }
      assembledBytes += bytes.byteLength;
      yield Buffer.from(bytes);
    }
  }

  const body = Readable.from(parts());
  const key = pdfKey(id);

  const upload = new Upload({
    client: getR2(),
    params: {
      Bucket: bucket(),
      Key: key,
      Body: body,
      ContentType: contentType || "application/pdf",
    },
    queueSize: 8 * 1024 * 1024,
    leavePartsOnError: false,
  });

  await upload.done();

  if (expectedBytes && expectedBytes > 0 && assembledBytes !== expectedBytes) {
    throw new Error(
      `Incomplete PDF assemble: expected ${expectedBytes} bytes, got ${assembledBytes}`,
    );
  }

  await Promise.all(partKeys.map((partKey) => deleteKey(partKey)));
  return { key, assembledBytes, partCount: partKeys.length };
}
