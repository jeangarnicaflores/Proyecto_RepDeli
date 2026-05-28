import prisma from "../../connections/prisma.js";
import HttpError from "../../utils/http-error.js";

const DEFAULT_CURRENCY = "CLP";

const toCatalogCard = (product) => ({
  id: product.id,
  name: product.name,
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
  availability: {
    inStock: product.stock > 0,
    stock: product.stock,
  },
});

const toProductDetail = (product) => ({
  ...toCatalogCard(product),
  description: product.description,
  condition: product.condition,
  purchaseOptions: [
    "Comprar ahora",
    "Agregar al carrito",
    "Contactar vendedor",
  ],
});

const buildProductWhere = ({
  q,
  categorySlug,
  vendorSlug,
  featured,
  onlyAvailable,
}) => {
  const where = {
    isActive: true,
  };

  if (categorySlug) {
    where.category = { slug: categorySlug };
  }

  if (vendorSlug) {
    where.vendor = { slug: vendorSlug };
  }

  if (featured !== null) {
    where.isFeatured = featured;
  }

  if (onlyAvailable) {
    where.stock = { gt: 0 };
  }

  if (q) {
    where.OR = [
      { name: { contains: q } },
      { shortDescription: { contains: q } },
      { description: { contains: q } },
      { category: { name: { contains: q } } },
      { vendor: { name: { contains: q } } },
    ];
  }

  return where;
};

export const listCatalogProducts = async (filters) => {
  const where = buildProductWhere(filters);

  const [total, products, categories, vendors] = await prisma.$transaction([
    prisma.product.count({ where }),
    prisma.product.findMany({
      where,
      include: {
        category: true,
        vendor: true,
      },
      orderBy: [{ isFeatured: "desc" }, { updatedAt: "desc" }],
      skip: filters.skip,
      take: filters.limit,
    }),
    prisma.category.findMany({
      where: {
        products: {
          some: {
            isActive: true,
          },
        },
      },
      select: {
        id: true,
        name: true,
        slug: true,
      },
      orderBy: {
        name: "asc",
      },
    }),
    prisma.vendor.findMany({
      where: {
        isActive: true,
        products: {
          some: {
            isActive: true,
          },
        },
      },
      select: {
        id: true,
        name: true,
        slug: true,
        city: true,
      },
      orderBy: {
        name: "asc",
      },
    }),
  ]);

  const totalPages = Math.max(Math.ceil(total / filters.limit), 1);

  return {
    page: filters.page,
    limit: filters.limit,
    total,
    totalPages,
    products: products.map(toCatalogCard),
    filters: {
      categories,
      vendors,
    },
  };
};

export const getCatalogProductDetail = async ({ productId }) => {
  const product = await prisma.product.findFirst({
    where: {
      id: productId,
      isActive: true,
    },
    include: {
      category: true,
      vendor: true,
    },
  });

  if (!product) {
    throw new HttpError(404, "Producto no encontrado.", "PRODUCT_NOT_FOUND");
  }

  const relatedProducts = await prisma.product.findMany({
    where: {
      isActive: true,
      id: { not: product.id },
      OR: [
        { categoryId: product.categoryId },
        { vendorId: product.vendorId },
      ],
    },
    include: {
      category: true,
      vendor: true,
    },
    orderBy: [{ isFeatured: "desc" }, { updatedAt: "desc" }],
    take: 8,
  });

  const sortedRelated = relatedProducts
    .map((item) => ({
      item,
      priceDistance: Math.abs(item.price - product.price),
      sameCategory: item.categoryId === product.categoryId ? 0 : 1,
    }))
    .sort((a, b) => {
      if (a.sameCategory !== b.sameCategory) return a.sameCategory - b.sameCategory;
      return a.priceDistance - b.priceDistance;
    })
    .slice(0, 6)
    .map((entry) => toCatalogCard(entry.item));

  return {
    product: toProductDetail(product),
    relatedProducts: sortedRelated,
  };
};

export const getCatalogSuggestions = async ({ q }) => {
  if (!q || q.length < 2) {
    return { query: q || "", suggestions: [] };
  }

  const results = await prisma.product.findMany({
    where: {
      isActive: true,
      OR: [{ name: { contains: q } }, { shortDescription: { contains: q } }],
    },
    select: {
      id: true,
      name: true,
      slug: true,
    },
    orderBy: {
      updatedAt: "desc",
    },
    take: 8,
  });

  return {
    query: q,
    suggestions: results.map((item) => ({
      type: "product",
      id: item.id,
      slug: item.slug,
      text: item.name,
    })),
  };
};
