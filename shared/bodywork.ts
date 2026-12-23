// New studio defaults and the optional owner draft share one menu.
// Saved settings remain authoritative for every booking and price.
const maintenance = "Maintenance Bodywork";
const targeted = "Targeted Bodywork";
const stretching = "Assisted Stretching";

const menu = [
  {
    name: stretching,
    section: maintenance,
    description:
      "Guided stretching for flexibility, range of motion and easier movement.",
    prices: [
      [30, 50],
      [60, 95],
      [90, 140],
    ],
  },
  {
    name: "Deep Tissue Massage",
    section: maintenance,
    description:
      "General massage for deeper muscle layers and connective tissue, with time for overall mobility.",
    prices: [
      [60, 115],
      [90, 170],
      [120, 230],
    ],
  },
  {
    name: "Therapeutic Massage",
    section: targeted,
    description:
      "Focused work on specific areas of discomfort, persistent tension or restricted movement.",
    prices: [
      [60, 125],
      [90, 190],
      [120, 250],
    ],
  },
  {
    name: "Sports Massage",
    section: targeted,
    description:
      "For athletes and active clients. Techniques may include deep tissue work, assisted stretching, dynamic cupping and soft tissue mobilization.",
    prices: [
      [60, 125],
      [90, 190],
      [120, 250],
    ],
  },
];

export function displayService(name: string) {
  return name === "Pre/Post Event Assisted Stretching" ? stretching : name;
}

export function bodyworkSection(name: string) {
  return (
    menu.find(item => item.name === displayService(name))?.section ??
    "Other services"
  );
}

export function groupBodywork<T extends { name: string }>(groups: T[]) {
  return [maintenance, targeted, "Other services"]
    .map(title => ({
      title,
      items: groups.filter(item => bodyworkSection(item.name) === title),
      summary:
        title === maintenance
          ? "Routine recovery, relaxation and overall mobility."
          : title === targeted
            ? "Focused work on selected areas. These sessions are not full-body massages."
            : "",
    }))
    .filter(section => section.items.length);
}

export function areaLimit(name: string, minutes: number) {
  if (bodyworkSection(name) !== targeted) return undefined;
  return ({ 60: 2, 90: 3, 120: 4 } as Record<number, number>)[minutes];
}

type Service = {
  name: string;
  price: number;
  durationMinutes: number;
  description: string;
};

export function missingBodyworkOptions(services: Service[]): Service[] {
  const rows = services.map(service => ({
    ...service,
    base: service.name.replace(/\s+—\s+\d+\s*Min$/i, ""),
  }));
  return menu.flatMap(item => {
    const existing = rows.filter(row => displayService(row.base) === item.name);
    return item.prices.flatMap(([minutes, price]) => {
      if (existing.some(row => row.durationMinutes === minutes)) return [];
      return [
        {
          name: `${existing[0]?.base ?? item.name} — ${minutes} Min`,
          durationMinutes: minutes,
          price,
          description: existing[0]?.description ?? item.description,
        },
      ];
    });
  });
}

export function studioMenu() {
  return menu.map(({name, description, prices}) => ({
    name, description, variants: prices.map(([minutes, price]) => ({minutes, price})),
  }));
}
