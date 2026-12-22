import mongoose, { Schema } from "mongoose";

const confirmationSchema = new Schema(
  {
    userId: { type: String, required: true, index: true },
    tokenHash: { type: String, required: true, unique: true },
    cartHash: { type: String, required: true },
    total: { type: Number, required: true },
    highValue: { type: Boolean, default: false },
    expiresAt: { type: Date, required: true },
    usedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

confirmationSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export type ConfirmationDoc = mongoose.InferSchemaType<typeof confirmationSchema>;
export const Confirmation =
  mongoose.models.Confirmation ?? mongoose.model("Confirmation", confirmationSchema);