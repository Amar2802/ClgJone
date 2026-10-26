import mongoose from "mongoose";

const messageSchema = new mongoose.Schema(
  {
    chatType: {
      type: String,
      enum: ["personal", "community"],
      default: "personal",
      index: true,
    },
    roomId: {
      type: String,
      default: "",
      trim: true,
      index: true,
    },
    sender: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: [true, "Sender is required"],
      index: true,
    },
    receiver: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: false,
      index: true,
    },
    content: {
      type: String,
      default: "",
      trim: true,
    },
    imageUrl: {
      type: String,
      trim: true,
    },
    media: {
      url: { type: String, trim: true, default: "" },
      name: { type: String, trim: true, default: "" },
      mimeType: { type: String, trim: true, default: "" },
      size: { type: Number, default: null },
      kind: {
        type: String,
        enum: ["image", "video", "audio", "file"],
        default: "file",
      },
    },
    isRead: {
      type: Boolean,
      default: false,
      index: true,
    },
    clientTempId: {
      type: String,
      trim: true,
      index: true,
      sparse: true,
    },
  },
  {
    timestamps: true,
  }
);

// Compound indexes for fast chat logs querying and pagination
messageSchema.index({ chatType: 1, roomId: 1, createdAt: -1 });
messageSchema.index({ chatType: 1, roomId: 1, createdAt: 1 });
messageSchema.index({ chatType: 1, sender: 1, receiver: 1, createdAt: -1 });
messageSchema.index({ chatType: 1, receiver: 1, sender: 1, createdAt: -1 });
messageSchema.index({ sender: 1, receiver: 1, createdAt: 1 });
messageSchema.index({ receiver: 1, sender: 1, createdAt: 1 });
messageSchema.index({ chatType: 1, sender: 1, receiver: 1, isRead: 1 });
messageSchema.index({ sender: 1, clientTempId: 1 }, { sparse: true });

const Message = mongoose.model("Message", messageSchema);

export default Message;
