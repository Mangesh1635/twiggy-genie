import mongoose from "mongoose";

const globalCache = globalThis as typeof globalThis & {
  _mongoosePromise?: Promise<typeof mongoose>;
};

export async function connectDb(): Promise<typeof mongoose> {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is not set");

  if (mongoose.connection.readyState === 1) return mongoose;

  globalCache._mongoosePromise ??= mongoose.connect(uri, {
    serverSelectionTimeoutMS: 10_000,
  });
  return globalCache._mongoosePromise;
}