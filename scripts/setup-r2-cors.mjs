import { S3Client, PutBucketCorsCommand, GetBucketCorsCommand } from "@aws-sdk/client-s3";

const client = new S3Client({
  region: "auto",
  endpoint: process.env.R2_ENDPOINT,
  forcePathStyle: true,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY_ID,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
  },
});

try {
  await client.send(
    new PutBucketCorsCommand({
      Bucket: process.env.R2_BUCKET,
      CORSConfiguration: {
        CORSRules: [
          {
            AllowedOrigins: [
              "http://localhost:3000",
              "https://*.vercel.app",
              "https://runbook.alisacore.com",
            ],
            AllowedMethods: ["GET", "PUT", "HEAD"],
            AllowedHeaders: ["*"],
            ExposeHeaders: ["ETag", "Content-Length"],
            MaxAgeSeconds: 3600,
          },
        ],
      },
    }),
  );
  console.log("cors set");
  const got = await client.send(
    new GetBucketCorsCommand({ Bucket: process.env.R2_BUCKET }),
  );
  console.log(JSON.stringify(got.CORSRules, null, 2));
} catch (e) {
  console.log("cors error", e.name, e.message);
}
