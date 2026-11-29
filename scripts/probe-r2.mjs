import { S3Client, PutObjectCommand, HeadBucketCommand } from "@aws-sdk/client-s3";

const names = ["runbook", "runbook-pdfs", "runbooks", "pdfs", "documents"];
const client = new S3Client({
  region: "auto",
  endpoint: process.env.R2_ENDPOINT,
  forcePathStyle: true,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY_ID,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
  },
});

for (const name of names) {
  try {
    await client.send(new HeadBucketCommand({ Bucket: name }));
    console.log("EXISTS", name);
  } catch (e) {
    console.log("head", name, e.name, e.$metadata?.httpStatusCode ?? e.message);
  }
}

try {
  await client.send(
    new PutObjectCommand({
      Bucket: "runbook",
      Key: "_healthcheck.txt",
      Body: "ok",
      ContentType: "text/plain",
    }),
  );
  console.log("PUT runbook ok");
} catch (e) {
  console.log("PUT runbook", e.name, e.$metadata?.httpStatusCode, e.message);
}
