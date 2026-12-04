import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { Dataset, FileMeta } from "./types";

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing env ${name}`);
  return value;
}

export function getR2() {
  return new S3Client({
    region: "auto",
    endpoint: required("R2_ENDPOINT"),
    forcePathStyle: true,
    credentials: {
      accessKeyId: required("R2_ACCESS_KEY_ID"),
      secretAccessKey: required("R2_SECRET_ACCESS_KEY"),
    },
  });
}

export function bucket() {
  return required("R2_BUCKET");
}

export function pdfKey(id: string) {
  return `uploads/${id}/source.pdf`;
}

export function metaKey(id: string) {
  return `uploads/${id}/meta.json`;
}

export function datasetKey(id: string) {
  return `uploads/${id}/dataset.json`;
}

export async function putJson(key: string, value: unknown) {
  await getR2().send(
    new PutObjectCommand({
      Bucket: bucket(),
      Key: key,
      Body: JSON.stringify(value, null, 2),
      ContentType: "application/json",
    }),
  );
}

export async function getJson<T>(key: string): Promise<T | null> {
  try {
    const res = await getR2().send(
      new GetObjectCommand({ Bucket: bucket(), Key: key }),
    );
    const text = await res.Body?.transformToString();
    if (!text) return null;
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

export async function getObjectText(key: string): Promise<string | null> {
  try {
    const res = await getR2().send(
      new GetObjectCommand({ Bucket: bucket(), Key: key }),
    );
    return (await res.Body?.transformToString()) ?? null;
  } catch {
    return null;
  }
}

export async function getObjectBytes(key: string): Promise<Uint8Array | null> {
  try {
    const res = await getR2().send(
      new GetObjectCommand({ Bucket: bucket(), Key: key }),
    );
    const bytes = await res.Body?.transformToByteArray();
    return bytes ?? null;
  } catch {
    return null;
  }
}

export async function headObjectSize(key: string): Promise<number | null> {
  try {
    const res = await getR2().send(
      new HeadObjectCommand({ Bucket: bucket(), Key: key }),
    );
    return typeof res.ContentLength === "number" ? res.ContentLength : null;
  } catch {
    return null;
  }
}

export async function putBytes(
  key: string,
  body: Buffer | Uint8Array,
  contentType: string,
) {
  await getR2().send(
    new PutObjectCommand({
      Bucket: bucket(),
      Key: key,
      Body: body,
      ContentType: contentType,
    }),
  );
}

export async function deleteKey(key: string) {
  await getR2().send(
    new DeleteObjectCommand({ Bucket: bucket(), Key: key }),
  );
}

export async function deleteUpload(id: string) {
  const prefix = `uploads/${id}/`;
  const client = getR2();
  let continuationToken: string | undefined;

  do {
    const listed = await client.send(
      new ListObjectsV2Command({
        Bucket: bucket(),
        Prefix: prefix,
        ContinuationToken: continuationToken,
      }),
    );
    const keys = (listed.Contents ?? [])
      .map((o) => o.Key)
      .filter((k): k is string => !!k);

    await Promise.all(keys.map((key) => deleteKey(key)));
    continuationToken = listed.IsTruncated
      ? listed.NextContinuationToken
      : undefined;
  } while (continuationToken);
}

export async function saveMeta(meta: FileMeta) {
  await putJson(metaKey(meta.id), meta);
}

export async function loadMeta(id: string) {
  return getJson<FileMeta>(metaKey(id));
}

export async function listMetas(): Promise<FileMeta[]> {
  const res = await getR2().send(
    new ListObjectsV2Command({
      Bucket: bucket(),
      Prefix: "uploads/",
    }),
  );
  const keys = (res.Contents ?? [])
    .map((o) => o.Key)
    .filter((k): k is string => !!k && k.endsWith("/meta.json"));

  const metas = await Promise.all(keys.map((k) => getJson<FileMeta>(k)));
  return metas
    .filter((m): m is FileMeta => !!m)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function loadDataset(id: string) {
  return getJson<Dataset>(datasetKey(id));
}

export async function presignPdfUpload(id: string, contentType: string) {
  const key = pdfKey(id);
  const url = await getSignedUrl(
    getR2(),
    new PutObjectCommand({
      Bucket: bucket(),
      Key: key,
      ContentType: contentType,
    }),
    { expiresIn: 60 * 30 },
  );
  return { url, key };
}

export async function presignPdfDownload(id: string) {
  const key = pdfKey(id);
  const url = await getSignedUrl(
    getR2(),
    new GetObjectCommand({
      Bucket: bucket(),
      Key: key,
    }),
    { expiresIn: 60 * 60 },
  );
  return { url, key };
}
