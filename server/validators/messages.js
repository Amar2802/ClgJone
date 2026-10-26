import Joi from "joi";

export const sendMessageSchema = Joi.object({
  body: Joi.object({
    receiverId: Joi.string()
      .trim()
      .min(1)
      .optional()
      .messages({
        "string.empty": "Receiver ID cannot be empty",
      }),
    recipient: Joi.string()
      .trim()
      .min(1)
      .optional()
      .messages({
        "string.empty": "Recipient cannot be empty",
      }),
    content: Joi.string().allow("").optional().default(""),
    imageUrl: Joi.string().allow("").optional(),
    clientTempId: Joi.string().allow("").optional(),
    tempId: Joi.string().allow("").optional(),
    media: Joi.alternatives().try(
      Joi.object({
        url: Joi.string().allow("").optional(),
        data: Joi.string().allow("").optional(),
        name: Joi.string().allow("").optional(),
        type: Joi.string().allow("").optional(),
        mimeType: Joi.string().allow("").optional(),
        size: Joi.number().allow(null).optional(),
        kind: Joi.string().valid("image", "video", "audio", "file").optional(),
      }).unknown(true),
      Joi.string().allow("").optional()
    ).optional(),
  })
    .or("receiverId", "recipient")
    .messages({
      "object.missing": "Receiver ID is required",
    })
    .unknown(true),
});

export const sendCommunityMessageSchema = Joi.object({
  body: Joi.object({
    content: Joi.string().allow("").optional().default(""),
    imageUrl: Joi.string().allow("").optional(),
    clientTempId: Joi.string().allow("").optional(),
    tempId: Joi.string().allow("").optional(),
    communityId: Joi.string().trim().allow("").optional(),
    roomId: Joi.string().trim().allow("").optional(),
    media: Joi.alternatives().try(
      Joi.object({
        url: Joi.string().allow("").optional(),
        data: Joi.string().allow("").optional(),
        name: Joi.string().allow("").optional(),
        type: Joi.string().allow("").optional(),
        mimeType: Joi.string().allow("").optional(),
        size: Joi.number().allow(null).optional(),
        kind: Joi.string().valid("image", "video", "audio", "file").optional(),
      }).unknown(true),
      Joi.string().allow("").optional()
    ).optional(),
  }).unknown(true),
});
