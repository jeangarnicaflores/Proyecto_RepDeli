import prisma from "../../connections/prisma.js";
import HttpError from "../../utils/http-error.js";

const DEFAULT_CURRENCY = "CLP";
const DEFAULT_CONDITION = "NUEVO";

const slugify = (value) => {
  const normalized = String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  return normalized || "producto";
};

const createUniqueSlug = async ({ delegate, baseValue }) => {
  const baseSlug = slugify(baseValue);

  for (let index = 0; index < 50; index += 1) {
    const candidate = index === 0 ? baseSlug : `${baseSlug}-${index + 1}`;
    const existing = await delegate.findUnique({
      where: { slug: candidate },
      select: { id: true },
    });

    if (!existing) {
      return candidate;
    }
  }

  return `${baseSlug}-${Date.now()}`;
};

const createShortDescription = (description) =>
  description.length > 140 ? `${description.slice(0, 137)}...` : description;

const toVendorProfile = (vendor) => {
  if (!vendor) return null;

  return {
    id: vendor.id,
    name: vendor.name,
    slug: vendor.slug,
    city: vendor.city,
    address: vendor.address,
    phone: vendor.phone,
    email: vendor.email,
    latitude: vendor.latitude,
    longitude: vendor.longitude,
    sector: vendor.sector,
    isActive: vendor.isActive,
  };
};

const toVendorProduct = (product) => ({
  id: product.id,
  name: product.name,
  slug: product.slug,
  brand: product.brand,
  location: product.location,
  productType: product.productType,
  shortDescription: product.shortDescription,
  description: product.description,
  imageUrl: product.imageUrl,
  price: {
    amount: product.price,
    currency: product.currency || DEFAULT_CURRENCY,
  },
  stock: product.stock,
  condition: product.condition,
  isActive: product.isActive,
  isFeatured: product.isFeatured,
  category: {
    id: product.category.id,
    name: product.category.name,
    slug: product.category.slug,
  },
  vendor: toVendorProfile(product.vendor),
  createdAt: product.createdAt,
  updatedAt: product.updatedAt,
});

const productInclude = {
  category: true,
  vendor: true,
};

const assertVendorUser = async (tx, userId) => {
  const user = await tx.user.findUnique({
    where: { id: userId },
    include: {
      vendorProfile: true,
    },
  });

  if (!user) {
    throw new HttpError(404, "Usuario no encontrado.", "USER_NOT_FOUND");
  }

  if (user.role !== "VENDEDOR") {
    throw new HttpError(
      403,
      "Solo los usuarios vendedores pueden gestionar productos.",
      "VENDOR_ROLE_REQUIRED",
    );
  }

  if (user.accountStatus === "SUSPENDED") {
    throw new HttpError(
      403,
      "Tu cuenta esta suspendida y no puede gestionar productos.",
      "ACCOUNT_SUSPENDED",
    );
  }

  return user;
};

const getOrCreateVendorProfile = async ({
  tx,
  user,
  vendorName,
  vendorCity,
}) => {
  if (user.vendorProfile) {
    const shouldUpdate =
      (vendorName && vendorName !== user.vendorProfile.name) ||
      (vendorCity && vendorCity !== user.vendorProfile.city) ||
      !user.vendorProfile.isActive;

    if (!shouldUpdate) {
      return user.vendorProfile;
    }

    return tx.vendor.update({
      where: { id: user.vendorProfile.id },
      data: {
        name: vendorName || user.vendorProfile.name,
        city: vendorCity || user.vendorProfile.city,
        isActive: true,
      },
    });
  }

  const name =
    vendorName || user.name || user.email?.split("@")[0] || "Comercio RepDeli";
  const slug = await createUniqueSlug({
    delegate: tx.vendor,
    baseValue: name,
  });

  return tx.vendor.create({
    data: {
      name,
      slug,
      city: vendorCity || null,
      ownerUserId: user.id,
      isActive: true,
    },
  });
};

const assertCategoryExists = async (tx, categoryId) => {
  const category = await tx.category.findUnique({
    where: { id: categoryId },
    select: { id: true },
  });

  if (!category) {
    throw new HttpError(404, "Categoria no encontrada.", "CATEGORY_NOT_FOUND");
  }
};

const findOwnedProduct = async ({ tx = prisma, userId, productId }) => {
  const product = await tx.product.findFirst({
    where: {
      id: productId,
      vendor: {
        ownerUserId: userId,
      },
    },
    include: productInclude,
  });

  if (!product) {
    throw new HttpError(
      404,
      "Producto no encontrado para este comercio.",
      "VENDOR_PRODUCT_NOT_FOUND",
    );
  }

  return product;
};

export const listVendorProductCategories = async ({ userId }) => {
  await assertVendorUser(prisma, userId);

  const categories = await prisma.category.findMany({
    select: {
      id: true,
      name: true,
      slug: true,
      imageUrl: true,
    },
    orderBy: {
      name: "asc",
    },
  });

  return { total: categories.length, categories };
};

export const listVendorProducts = async ({ userId }) => {
  const user = await assertVendorUser(prisma, userId);

  if (!user.vendorProfile) {
    return {
      total: 0,
      vendor: null,
      products: [],
    };
  }

  const products = await prisma.product.findMany({
    where: {
      vendorId: user.vendorProfile.id,
    },
    include: productInclude,
    orderBy: [{ isActive: "desc" }, { updatedAt: "desc" }],
  });

  return {
    total: products.length,
    vendor: toVendorProfile(user.vendorProfile),
    products: products.map(toVendorProduct),
  };
};

export const updateVendorProfile = async ({
  userId,
  vendorName,
  vendorCity,
  vendorAddress,
  vendorPhone,
  vendorEmail,
  vendorLatitude,
  vendorLongitude,
  vendorSector,
}) => {
  const vendor = await prisma.$transaction(async (tx) => {
    const user = await assertVendorUser(tx, userId);

    const data = {
      name: vendorName,
      city: vendorCity,
      address: vendorAddress,
      phone: vendorPhone,
      email: vendorEmail,
      latitude: vendorLatitude,
      longitude: vendorLongitude,
      sector: vendorSector,
      isActive: true,
    };

    if (user.vendorProfile) {
      return tx.vendor.update({
        where: { id: user.vendorProfile.id },
        data,
      });
    }

    const slug = await createUniqueSlug({
      delegate: tx.vendor,
      baseValue: vendorName,
    });

    return tx.vendor.create({
      data: {
        ...data,
        slug,
        ownerUserId: user.id,
      },
    });
  });

  return {
    message: "Datos del comercio guardados correctamente.",
    vendor: toVendorProfile(vendor),
  };
};

export const createVendorProduct = async ({
  userId,
  vendorName,
  vendorCity,
  name,
  categoryId,
  price,
  description,
  stock,
  imageUrl,
  brand,
  location,
  productType,
  condition,
}) => {
  const product = await prisma.$transaction(async (tx) => {
    const user = await assertVendorUser(tx, userId);
    const vendor = await getOrCreateVendorProfile({
      tx,
      user,
      vendorName,
      vendorCity,
    });

    await assertCategoryExists(tx, categoryId);

    const slug = await createUniqueSlug({
      delegate: tx.product,
      baseValue: `${vendor.slug}-${name}`,
    });

    return tx.product.create({
      data: {
        name,
        slug,
        brand,
        location,
        productType,
        shortDescription: createShortDescription(description),
        description,
        imageUrl,
        price,
        currency: DEFAULT_CURRENCY,
        stock,
        condition: condition || DEFAULT_CONDITION,
        isActive: true,
        isFeatured: false,
        categoryId,
        vendorId: vendor.id,
      },
      include: productInclude,
    });
  });

  return {
    message: "Producto publicado correctamente.",
    product: toVendorProduct(product),
  };
};

export const updateVendorProduct = async ({
  userId,
  productId,
  name,
  categoryId,
  price,
  description,
  stock,
  imageUrl,
  brand,
  location,
  productType,
  condition,
}) => {
  const product = await prisma.$transaction(async (tx) => {
    await assertVendorUser(tx, userId);
    const currentProduct = await findOwnedProduct({ tx, userId, productId });

    if (categoryId) {
      await assertCategoryExists(tx, categoryId);
    }

    const data = {};

    if (name !== undefined) {
      data.name = name;
      data.slug = await createUniqueSlug({
        delegate: tx.product,
        baseValue: `${currentProduct.vendor.slug}-${name}`,
      });
    }

    if (categoryId !== undefined) data.categoryId = categoryId;
    if (price !== undefined) data.price = price;
    if (description !== undefined) {
      data.description = description;
      data.shortDescription = createShortDescription(description);
    }
    if (stock !== undefined) data.stock = stock;
    if (imageUrl !== undefined) data.imageUrl = imageUrl;
    if (brand !== undefined) data.brand = brand;
    if (location !== undefined) data.location = location;
    if (productType !== undefined) data.productType = productType;
    if (condition !== undefined)
      data.condition = condition || DEFAULT_CONDITION;

    return tx.product.update({
      where: { id: currentProduct.id },
      data,
      include: productInclude,
    });
  });

  return {
    message: "Producto actualizado correctamente.",
    product: toVendorProduct(product),
  };
};

export const updateVendorProductStatus = async ({
  userId,
  productId,
  isActive,
}) => {
  const product = await prisma.$transaction(async (tx) => {
    await assertVendorUser(tx, userId);
    const currentProduct = await findOwnedProduct({ tx, userId, productId });

    return tx.product.update({
      where: { id: currentProduct.id },
      data: { isActive },
      include: productInclude,
    });
  });

  return {
    message: isActive
      ? "Producto activado correctamente."
      : "Producto desactivado correctamente.",
    product: toVendorProduct(product),
  };
};

export const listPublicVendorCatalog = async ({ vendorSlug }) => {
  const vendor = await prisma.vendor.findFirst({
    where: {
      slug: vendorSlug,
      isActive: true,
    },
    select: {
      id: true,
      name: true,
      slug: true,
      city: true,
      address: true,
      phone: true,
      email: true,
      latitude: true,
      longitude: true,
      sector: true,
      isActive: true,
    },
  });

  if (!vendor) {
    throw new HttpError(404, "Comercio no encontrado.", "VENDOR_NOT_FOUND");
  }

  const products = await prisma.product.findMany({
    where: {
      vendorId: vendor.id,
      isActive: true,
      stock: {
        gt: 0,
      },
    },
    include: productInclude,
    orderBy: [{ category: { name: "asc" } }, { name: "asc" }],
  });

  const categoriesMap = new Map();

  for (const product of products) {
    categoriesMap.set(product.category.id, {
      id: product.category.id,
      name: product.category.name,
      slug: product.category.slug,
    });
  }

  return {
    vendor,
    total: products.length,
    categories: Array.from(categoriesMap.values()),
    products: products.map(toVendorProduct),
  };
};
