import prisma from "../src/connections/prisma.js";

const main = async () => {
  const category = await prisma.category.upsert({
    where: { slug: "frenos" },
    create: {
      name: "Frenos",
      slug: "frenos",
      imageUrl: "https://picsum.photos/seed/frenos/600/400",
    },
    update: {},
  });

  const vendor = await prisma.vendor.upsert({
    where: { slug: "repuestos-norte" },
    create: {
      name: "Repuestos Norte",
      slug: "repuestos-norte",
      city: "Antofagasta",
      isActive: true,
    },
    update: {},
  });

  const product = await prisma.product.create({
    data: {
      name: "Pastillas de freno delanteras",
      slug: `pastillas-freno-delanteras-${Date.now()}`,
      brand: "Bosch",
      location: "Antofagasta",
      productType: "Repuesto",
      shortDescription: "Pastillas de freno para vehiculo liviano.",
      description:
        "Producto para sistema de frenos, compatible con uso urbano y ruta.",
      imageUrl: "https://picsum.photos/seed/pastillas-freno/800/500",
      price: 34990,
      currency: "CLP",
      stock: 10,
      condition: "NUEVO",
      isActive: true,
      isFeatured: true,
      categoryId: category.id,
      vendorId: vendor.id,
    },
  });

  console.log("Producto creado:", product.name);
};

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
