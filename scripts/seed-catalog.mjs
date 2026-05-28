import prisma from "../src/connections/prisma.js";

const categorySeed = [
  { name: "Repuestos", slug: "repuestos" },
  { name: "Aceites y Lubricantes", slug: "aceites-lubricantes" },
  { name: "Frenos", slug: "frenos" },
  { name: "Electricidad", slug: "electricidad" },
  { name: "Accesorios", slug: "accesorios" },
];

const vendorSeed = [
  { name: "AutoPartes Centro", slug: "autopartes-centro", city: "Santiago" },
  { name: "Mecanica Norte", slug: "mecanica-norte", city: "Antofagasta" },
  { name: "Garage Sur", slug: "garage-sur", city: "Concepcion" },
  { name: "Repuestos Express", slug: "repuestos-express", city: "Valparaiso" },
  { name: "Motores Pro", slug: "motores-pro", city: "La Serena" },
];

const productBlueprints = [
  {
    categorySlug: "repuestos",
    items: [
      ["Filtro de aire premium", 12990],
      ["Kit correa de distribucion", 78990],
      ["Bomba de agua reforzada", 54990],
      ["Alternador 90A", 119990],
      ["Motor de arranque compacto", 102990],
      ["Sensor de oxigeno 4 cables", 45990],
      ["Termostato de motor", 15990],
      ["Radiador aluminio", 139990],
      ["Polea tensora", 36990],
      ["Reten de valvula set", 10990],
    ],
  },
  {
    categorySlug: "aceites-lubricantes",
    items: [
      ["Aceite sintetico 5W-30 1L", 8990],
      ["Aceite sintetico 5W-30 4L", 29990],
      ["Aceite semisintetico 10W-40 4L", 24990],
      ["Liquido de frenos DOT4 500ml", 6990],
      ["Aditivo limpiador de inyectores", 5990],
      ["Grasa multiproposito 500g", 4990],
      ["Aceite caja automatica ATF", 12990],
      ["Refrigerante concentrado 1L", 8490],
      ["Limpiador de motor interno", 7490],
      ["Lubricante cadena aerosol", 5490],
    ],
  },
  {
    categorySlug: "frenos",
    items: [
      ["Pastillas de freno delanteras", 34990],
      ["Pastillas de freno traseras", 28990],
      ["Disco de freno ventilado", 57990],
      ["Kit tambor de freno", 52990],
      ["Sensor desgaste de pastillas", 9990],
      ["Cilindro maestro de freno", 69990],
      ["Manguera de freno reforzada", 14990],
      ["Servo freno universal", 129990],
      ["Zapatas de freno traseras", 24990],
      ["Liquido frenos DOT5.1 1L", 9990],
    ],
  },
  {
    categorySlug: "electricidad",
    items: [
      ["Bateria 60Ah sellada", 89990],
      ["Bateria 70Ah sellada", 99990],
      ["Ampolleta LED H4 par", 18990],
      ["Ampolleta LED H7 par", 19990],
      ["Fusibles mini set x20", 4990],
      ["Relay universal 12V", 3490],
      ["Bobina de encendido", 42990],
      ["Cables de bujia set", 23990],
      ["Modulo de encendido", 45990],
      ["Sensor de temperatura", 12990],
    ],
  },
  {
    categorySlug: "accesorios",
    items: [
      ["Camara de retroceso HD", 24990],
      ["Soporte celular magnetico", 6990],
      ["Cubrevolante ergonomico", 8990],
      ["Tapetes de goma universales", 21990],
      ["Compresor portatil 12V", 27990],
      ["Cargador USB doble 12V", 5990],
      ["Organizador de maleta", 11990],
      ["Kit limpieza interior", 10990],
      ["Cobertor vehiculo impermeable", 34990],
      ["Lampara taller recargable", 16990],
    ],
  },
];

const slugify = (text) =>
  text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-");

const buildProductDescription = ({ name, categoryName, vendorName }) =>
  `${name}. Producto de la categoria ${categoryName}, distribuido por ${vendorName}. Compatible con uso automotriz urbano y ruta, con foco en durabilidad y rendimiento.`;

const seedCatalog = async () => {
  const categories = {};
  const vendors = {};

  for (const category of categorySeed) {
    const saved = await prisma.category.upsert({
      where: { slug: category.slug },
      create: {
        ...category,
        imageUrl: `https://picsum.photos/seed/category-${category.slug}/600/400`,
      },
      update: {
        name: category.name,
        imageUrl: `https://picsum.photos/seed/category-${category.slug}/600/400`,
      },
    });
    categories[category.slug] = saved;
  }

  for (const vendor of vendorSeed) {
    const saved = await prisma.vendor.upsert({
      where: { slug: vendor.slug },
      create: vendor,
      update: vendor,
    });
    vendors[vendor.slug] = saved;
  }

  const vendorList = Object.values(vendors);
  let createdOrUpdated = 0;
  let inactiveCount = 0;
  let featuredCount = 0;
  let sequence = 0;

  for (const blueprint of productBlueprints) {
    for (const [name, basePrice] of blueprint.items) {
      const category = categories[blueprint.categorySlug];
      const vendor = vendorList[sequence % vendorList.length];
      const slug = slugify(`${name}-${category.slug}`);
      const stock = (sequence * 3 + 7) % 22;
      const isActive = sequence % 11 !== 0;
      const isFeatured = sequence % 5 === 0;
      const price = basePrice + (sequence % 4) * 1200;

      if (!isActive) inactiveCount += 1;
      if (isFeatured) featuredCount += 1;

      await prisma.product.upsert({
        where: { slug },
        create: {
          name,
          slug,
          shortDescription: `${name} para mantenimiento y reparacion vehicular.`,
          description: buildProductDescription({
            name,
            categoryName: category.name,
            vendorName: vendor.name,
          }),
          imageUrl: `https://picsum.photos/seed/product-${slug}/800/500`,
          price,
          currency: "CLP",
          stock,
          condition: "NUEVO",
          isActive,
          isFeatured,
          categoryId: category.id,
          vendorId: vendor.id,
        },
        update: {
          name,
          shortDescription: `${name} para mantenimiento y reparacion vehicular.`,
          description: buildProductDescription({
            name,
            categoryName: category.name,
            vendorName: vendor.name,
          }),
          imageUrl: `https://picsum.photos/seed/product-${slug}/800/500`,
          price,
          currency: "CLP",
          stock,
          condition: "NUEVO",
          isActive,
          isFeatured,
          categoryId: category.id,
          vendorId: vendor.id,
        },
      });

      createdOrUpdated += 1;
      sequence += 1;
    }
  }

  return { createdOrUpdated, inactiveCount, featuredCount };
};

const run = async () => {
  try {
    const result = await seedCatalog();
    console.log(
      `[seed-catalog] Productos procesados: ${result.createdOrUpdated}. Inactivos: ${result.inactiveCount}. Destacados: ${result.featuredCount}.`,
    );
  } finally {
    await prisma.$disconnect();
  }
};

run().catch((error) => {
  console.error("[seed-catalog] Error:", error);
  process.exit(1);
});
