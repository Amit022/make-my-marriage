import "dotenv/config";
import { ListObjectsV2Command, S3ServiceException } from "@aws-sdk/client-s3";
import { openPrivateR2Bucket } from "./infrastructure/r2/client.js";

async function verifyR2() {
  let storage: ReturnType<typeof openPrivateR2Bucket>;
  try {
    storage = openPrivateR2Bucket();
  } catch (error) {
    console.error(error instanceof Error ? error.message : "R2 configuration is invalid.");
    process.exitCode = 1;
    return;
  }

  try {
    await storage.client.send(
      new ListObjectsV2Command({ Bucket: storage.bucket, Prefix: "__connection_check__/", MaxKeys: 1 }),
      { abortSignal: AbortSignal.timeout(10_000) },
    );
    console.log("R2 connection verified. No objects were created or changed.");
  } catch (error) {
    const status = error instanceof S3ServiceException ? error.$metadata.httpStatusCode : undefined;
    console.error(status === 403
      ? "R2 denied access. Check the key pair and its permission for this bucket."
      : status === 404
        ? "R2 bucket was not found. Check the account ID and bucket name."
        : "Could not verify R2. Check the bucket, credentials, and network connection.");
    process.exitCode = 1;
  } finally {
    storage.client.destroy();
  }
}

await verifyR2();
