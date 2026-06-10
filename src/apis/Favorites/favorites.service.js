import prisma from "../../connections/prisma.js";
import HttpError from "../../utils/http-error.js";

const DEFAULT_CURRENCY = "CLP";

const toCatalogCard = (product, isFavorite = true) => ({
  id: product.id,
  name: product.name,
  brand: product.brand,
  location: product.location,
  productType: product.productType,
  imageUrl: product.imageUrl,
  category: {
    id: product.category.id,
    name: product.category.name,
    slug: product.category.slug,
  },
  vendor: {
    id: product.vendor.id,
    name: product.vendor.name,
    slug: product.vendor.slug,
    city: product.vendor.city,
  },
  price: {
    amount: product.price,
    currency: product.currency || DEFAULT_CURRENCY,
  },
  shortDescription: product.shortDescription,
  isFeatured: product.isFeatured,
  isFavorite,
  availability: {
    inStock: product.stock > 0,
    stock: product.stock,
  },
});

export const listFavorites = async ({ userId }) => {
  const favorites = await prisma.favorite.findMany({
    where: {
      userId,
      product: {
        isActive: true,
      },
    },
    include: {
      product: {
        include: {
          category: true,
          vendor: true,
        },
      },
    },
    orderBy: {
      createdAt: "desc",
    },
  });

  return {
    total: favorites.length,
    favorites: favorites.map((favorite) => ({
      id: favorite.id,
      createdAt: favorite.createdAt,
      product: toCatalogCard(favorite.product, true),
    })),
  };
};

export const addFavorite = async ({ userId, productId }) => {
  const product = await prisma.product.findFirst({
    where: {
      id: productId,
      isActive: true,
    },
  });

  if (!product) {
    throw new HttpError(404, "Producto no encontrado.", "PRODUCT_NOT_FOUND");
  }

  const favorite = await prisma.favorite.upsert({
    where: {
      userId_productId: {
        userId,
        productId,
      },
    },
    create: {
      userId,
      productId,
    },
    update: {},
    include: {
      product: {
        include: {
          category: true,
          vendor: true,
        },
      },
    },
  });

  return {
    favorite: {
      id: favorite.id,
      createdAt: favorite.createdAt,
      product: toCatalogCard(favorite.product, true),
    },
  };
};

export const removeFavorite = async ({ userId, productId }) => {
  await prisma.favorite.deleteMany({
    where: {
      userId,
      productId,
    },
  });

  return {
    removed: true,
    productId,
  };
};

export const checkFavorite = async ({ userId, productId }) => {
  const favorite = await prisma.favorite.findUnique({
    where: {
      userId_productId: {
        userId,
        productId,
      },
    },
  });

  return {
    productId,
    isFavorite: Boolean(favorite),
  };
};
