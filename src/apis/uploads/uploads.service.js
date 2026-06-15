import {
  cloudinaryFolders,
  uploadImageDataUri,
} from "../../utils/cloudinary-service.js";

const buildPrefix = (type, id) => {
  const suffix = id || "nuevo";
  return `${type}_${suffix}`;
};

export const uploadProfileImage = ({ userId, imageDataUri }) =>
  uploadImageDataUri({
    imageDataUri,
    folder: cloudinaryFolders.profiles,
    publicIdPrefix: buildPrefix("perfil", userId),
  });

export const uploadProductImage = ({ productId, imageDataUri }) =>
  uploadImageDataUri({
    imageDataUri,
    folder: cloudinaryFolders.products,
    publicIdPrefix: buildPrefix("producto", productId),
  });
