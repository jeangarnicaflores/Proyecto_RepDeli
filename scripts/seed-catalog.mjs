import prisma from "../src/connections/prisma.js";
import { hashPassword } from "../src/utils/security.js";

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

const testPassword = "RepDeli1!";

const testAccountSeed = [
  {
    name: "Cliente Demo",
    email: "cliente@repdeli.test",
    phone: "+56911111111",
    role: "CLIENTE",
  },
  {
    name: "Vendedor Demo",
    email: "vendedor@repdeli.test",
    phone: "+56922222222",
    role: "VENDEDOR",
    vendor: {
      name: "Tienda Demo RepDeli",
      slug: "tienda-demo-repdeli",
      city: "Santiago",
    },
  },
  {
    name: "Repartidor Demo",
    email: "repartidor@repdeli.test",
    phone: "+56933333333",
    role: "REPARTIDOR",
    driver: {
      isAvailable: true,
    },
  },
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

const ensureTermsAcceptance = async ({ tx, userId }) => {
  const existing = await tx.termsAcceptance.findFirst({
    where: {
      userId,
      version: "v1",
      source: "seed_test_accounts",
    },
  });

  if (existing) return;

  await tx.termsAcceptance.create({
    data: {
      userId,
      version: "v1",
      source: "seed_test_accounts",
    },
  });
};

const ensureVendorProfile = async ({ tx, userId, vendor }) => {
  const existing = await tx.vendor.findFirst({
    where: {
      OR: [{ ownerUserId: userId }, { slug: vendor.slug }],
    },
  });

  if (existing) {
    await tx.vendor.update({
      where: { id: existing.id },
      data: {
        name: vendor.name,
        slug: vendor.slug,
        city: vendor.city,
        ownerUserId: userId,
        isActive: true,
      },
    });
    return;
  }

  await tx.vendor.create({
    data: {
      ...vendor,
      ownerUserId: userId,
      isActive: true,
    },
  });
};

const seedTestAccounts = async () => {
  let createdOrUpdated = 0;

  for (const account of testAccountSeed) {
    await prisma.$transaction(async (tx) => {
      const now = new Date();
      const passwordHash = hashPassword(testPassword);
      const user = await tx.user.upsert({
        where: { email: account.email },
        create: {
          name: account.name,
          email: account.email,
          phone: account.phone,
          role: account.role,
          accountStatus: "ACTIVE",
          emailVerifiedAt: now,
          passwordHash,
          mustChangePassword: false,
          failedLoginAttempts: 0,
          lockedUntil: null,
        },
        update: {
          name: account.name,
          phone: account.phone,
          role: account.role,
          accountStatus: "ACTIVE",
          emailVerifiedAt: now,
          passwordHash,
          mustChangePassword: false,
          failedLoginAttempts: 0,
          lockedUntil: null,
          pendingEmail: null,
        },
      });

      await tx.authAccount.upsert({
        where: {
          provider_providerAccountId: {
            provider: "EMAIL",
            providerAccountId: account.email,
          },
        },
        create: {
          userId: user.id,
          provider: "EMAIL",
          providerAccountId: account.email,
        },
        update: {
          userId: user.id,
        },
      });

      await ensureTermsAcceptance({ tx, userId: user.id });

      if (account.vendor) {
        await ensureVendorProfile({
          tx,
          userId: user.id,
          vendor: account.vendor,
        });
      }

      if (account.driver) {
        await tx.driverProfile.upsert({
          where: { userId: user.id },
          create: {
            userId: user.id,
            isAvailable: account.driver.isAvailable,
          },
          update: {
            isAvailable: account.driver.isAvailable,
          },
        });
      }
    });

    createdOrUpdated += 1;
  }

  return { createdOrUpdated };
};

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
    const testAccounts = await seedTestAccounts();
    console.log(
      `[seed-catalog] Productos procesados: ${result.createdOrUpdated}. Inactivos: ${result.inactiveCount}. Destacados: ${result.featuredCount}.`,
    );
    console.log(
      `[seed-catalog] Cuentas de prueba procesadas: ${testAccounts.createdOrUpdated}.`,
    );
  } finally {
    await prisma.$disconnect();
  }
};

run().catch((error) => {
  console.error("[seed-catalog] Error:", error);
  process.exit(1);
});
