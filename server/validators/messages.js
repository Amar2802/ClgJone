import Joi from "joi";

export const sendMessageSchema = Joi.object({
  body: Joi.object({
    receiverId: Joi.string()
      .min(1)
      .required()
      .messages({
        "string.empty": "Receiver ID is required",
    }),
    content: Joi.string().allow("").optional().default(""),
    imageUrl: Joi.string().uri().allow("").optional(),
    media: Joi.object({
      url: Joi.string().uri().allow("").optional(),
      name: Joi.string().allow("").optional(),
      mimeType: Joi.string().allow("").optional(),
      size: Joi.number().allow(null).optional(),
      kind: Joi.string().valid("image", "video", "audio", "file").optional(),
    }).optional(),
  }),
});

export const sendCommunityMessageSchema = Joi.object({
  body: Joi.object({
    content: Joi.string().allow("").optional().default(""),
    imageUrl: Joi.string().uri().allow("").optional(),
    media: Joi.object({
      url: Joi.string().uri().allow("").optional(),
      name: Joi.string().allow("").optional(),
      mimeType: Joi.string().allow("").optional(),
      size: Joi.number().allow(null).optional(),
      kind: Joi.string().valid("image", "video", "audio", "file").optional(),
    }).optional(),
  }),
});
