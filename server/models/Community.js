import mongoose from "mongoose";

const communitySchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "Community name is required"],
      trim: true,
      minlength: 2,
      maxlength: 100,
    },
    description: {
      type: String,
      default: "",
      trim: true,
      maxlength: 500,
    },
    category: {
      type: String,
      default: "General",
      enum: ["College / Campus", "Aspirants & Preppers", "Flatmates & Housing", "General"],
      trim: true,
    },
    icon: {
      type: String,
      default: "groups",
      trim: true,
    },
    creator: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    members: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        index: true,
      },
    ],
  },
  { timestamps: true }
);

const Community = mongoose.model("Community", communitySchema);
export default Community;
