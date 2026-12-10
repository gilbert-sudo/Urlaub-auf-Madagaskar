const DEFAULT_MADAGASCAR_ACTIVITIES = [
  // Antananarivo & Flights / Transfers
  {
    title: 'Arrival in Antananarivo & Airport Transfer',
    category: 'Transfer',
    region: 'Antananarivo',
    duration: '1-2 hours',
    defaultTimeSlot: 'Afternoon',
    description: 'Meet & greet at Ivato International Airport with private transfer to hotel.',
    coordinates: { lat: -18.7969, lng: 47.4788 },
    isPredefined: true
  },
  {
    title: 'Departure & International Airport Transfer',
    category: 'Flight',
    region: 'Antananarivo',
    duration: '1-2 hours',
    defaultTimeSlot: 'Afternoon',
    description: 'Transfer to Ivato International Airport for return international flight.',
    coordinates: { lat: -18.7969, lng: 47.4788 },
    isPredefined: true
  },
  {
    title: 'Domestic Flight Transfer',
    category: 'Flight',
    region: 'General',
    duration: '2 hours',
    defaultTimeSlot: 'Morning',
    description: 'Airport drop-off and domestic flight connection within Madagascar.',
    isPredefined: true
  },
  {
    title: 'Antananarivo City & Rova Palace Tour',
    category: 'Culture',
    region: 'Antananarivo',
    duration: 'Half Day',
    defaultTimeSlot: 'Morning',
    description: 'Guided heritage walk through Haute-Ville, Queen’s Palace (Rova), and local markets.',
    coordinates: { lat: -18.9236, lng: 47.5322 },
    isPredefined: true
  },
  {
    title: 'Ambohimanga Royal Hill Excursion',
    category: 'Culture',
    region: 'Antananarivo',
    duration: 'Half Day',
    defaultTimeSlot: 'Morning',
    description: 'Visit the UNESCO World Heritage royal fortress and sacred hill outside Tana.',
    coordinates: { lat: -18.7592, lng: 47.5628 },
    isPredefined: true
  },
  {
    title: "Lemurs' Park Guided Visit",
    category: 'Wildlife',
    region: 'Antananarivo',
    duration: '2-3 hours',
    defaultTimeSlot: 'Morning',
    description: 'Walk through a private botanical reserve spotting 9 free-roaming lemur species.',
    coordinates: { lat: -18.9436, lng: 47.3497 },
    isPredefined: true
  },

  // RN7 South Circuit
  {
    title: 'Drive Antananarivo – Antsirabe via Ambatolampy',
    category: 'Transfer',
    region: 'Antsirabe',
    duration: 'Full Day',
    defaultTimeSlot: 'Full Day',
    description: 'Scenic Highlands drive south along RN7 through terraced rice fields and villages.',
    coordinates: { lat: -19.8659, lng: 47.0333 },
    isPredefined: true
  },
  {
    title: 'Ambatolampy Aluminum Foundry Workshop',
    category: 'Culture',
    region: 'Antsirabe',
    duration: '1 hour',
    defaultTimeSlot: 'Morning',
    description: 'Traditional artisanal foundry crafting cookware from recycled aluminum.',
    coordinates: { lat: -19.3833, lng: 47.4167 },
    isPredefined: true
  },
  {
    title: 'Antsirabe City Tour & Artisan Workshops',
    category: 'Culture',
    region: 'Antsirabe',
    duration: 'Half Day',
    defaultTimeSlot: 'Morning',
    description: 'Explore thermal spa architecture, pousse-pousse streets, zebu horn and gem cutters.',
    coordinates: { lat: -19.8659, lng: 47.0333 },
    isPredefined: true
  },
  {
    title: 'Lake Tritriva & Andraikiba Crater Excursion',
    category: 'Excursion',
    region: 'Antsirabe',
    duration: 'Half Day',
    defaultTimeSlot: 'Afternoon',
    description: 'Visit the emerald volcanic crater lake of Tritriva and lakeside legends.',
    coordinates: { lat: -19.9286, lng: 46.9255 },
    isPredefined: true
  },
  {
    title: 'Ambositra Zafimaniry Woodcarving Visit',
    category: 'Culture',
    region: 'Ambositra',
    duration: '1-2 hours',
    defaultTimeSlot: 'Morning',
    description: 'Discover Madagascar’s woodcarving capital and UNESCO-recognized Zafimaniry craft.',
    coordinates: { lat: -20.5303, lng: 47.2434 },
    isPredefined: true
  },
  {
    title: 'Drive Antsirabe – Ranomafana',
    category: 'Transfer',
    region: 'Ranomafana',
    duration: 'Full Day',
    defaultTimeSlot: 'Full Day',
    description: 'Scenic journey from the Highlands down into the lush eastern rainforest.',
    coordinates: { lat: -21.2586, lng: 47.4203 },
    isPredefined: true
  },
  {
    title: 'Ranomafana National Park Guided Rainforest Hike',
    category: 'National Park',
    region: 'Ranomafana',
    duration: 'Half Day',
    defaultTimeSlot: 'Morning',
    description: 'Guided trek searching for golden bamboo lemurs, sifakas, chameleons, and waterfalls.',
    coordinates: { lat: -21.2586, lng: 47.4203 },
    isPredefined: true
  },
  {
    title: 'Ranomafana Nocturnal Wildlife Walk',
    category: 'Wildlife',
    region: 'Ranomafana',
    duration: '1-2 hours',
    defaultTimeSlot: 'Evening',
    description: 'Night walk along the forest edge to spot mouse lemurs, leaf-tailed geckos, and frogs.',
    coordinates: { lat: -21.2586, lng: 47.4203 },
    isPredefined: true
  },
  {
    title: 'Sahambavy Tea Plantation Walk',
    category: 'Excursion',
    region: 'Sahambavy',
    duration: '2 hours',
    defaultTimeSlot: 'Afternoon',
    description: 'Stroll through Madagascar’s only tea estate overlooking Lake Sahambavy.',
    coordinates: { lat: -21.4419, lng: 47.2536 },
    isPredefined: true
  },
  {
    title: 'Anja Community Reserve Ring-Tailed Lemurs',
    category: 'Wildlife',
    region: 'Ambalavao',
    duration: '2 hours',
    defaultTimeSlot: 'Morning',
    description: 'Close-up encounters with ring-tailed lemurs (Maki) amid dramatic granite boulders.',
    coordinates: { lat: -21.8524, lng: 46.8442 },
    isPredefined: true
  },
  {
    title: 'Ambalavao Antemoro Paper & Silk Workshop',
    category: 'Culture',
    region: 'Ambalavao',
    duration: '1 hour',
    defaultTimeSlot: 'Morning',
    description: 'Watch traditional floral bark paper making and hand-woven wild silk textiles.',
    coordinates: { lat: -21.8333, lng: 46.9333 },
    isPredefined: true
  },
  {
    title: 'Isalo National Park Canyon & Natural Pool Trek',
    category: 'National Park',
    region: 'Isalo',
    duration: 'Full Day',
    defaultTimeSlot: 'Morning',
    description: 'Hike Jurassic sandstone canyons, oasis waterfalls, and swim in the Piscine Naturelle.',
    coordinates: { lat: -22.5489, lng: 45.3670 },
    isPredefined: true
  },
  {
    title: 'Sunset at Window of Isalo (La Fenêtre)',
    category: 'Excursion',
    region: 'Isalo',
    duration: '1-2 hours',
    defaultTimeSlot: 'Evening',
    description: 'Iconic golden-hour sunset framed through Isalo’s natural sandstone rock window.',
    coordinates: { lat: -22.5967, lng: 45.3458 },
    isPredefined: true
  },
  {
    title: 'Drive Isalo – Tulear / Sarondrano',
    category: 'Transfer',
    region: 'Tulear',
    duration: 'Full Day',
    defaultTimeSlot: 'Full Day',
    description: 'Journey through Zombitse forest, baobab plains, and Mahafaly tombs to the southwest coast.',
    coordinates: { lat: -23.3516, lng: 43.6855 },
    isPredefined: true
  },
  {
    title: 'Sarondrano Beach & Lagoon Relaxation',
    category: 'Beach & Leisure',
    region: 'Sarondrano',
    duration: 'Full Day',
    defaultTimeSlot: 'Full Day',
    description: 'Leisure day along the turquoise Mozambique Channel lagoon and white sand peninsula.',
    coordinates: { lat: -23.5167, lng: 43.7333 },
    isPredefined: true
  },
  {
    title: 'Ifaty Spiny Forest (Reniala Reserve) Visit',
    category: 'National Park',
    region: 'Ifaty',
    duration: '2 hours',
    defaultTimeSlot: 'Morning',
    description: 'Guided walk through ancient baobabs, endemic spiny flora, and rare desert birds.',
    coordinates: { lat: -23.1235, lng: 43.6197 },
    isPredefined: true
  },
  {
    title: 'Pirogue Sailing & Reef Snorkeling',
    category: 'Beach & Leisure',
    region: 'Tulear',
    duration: 'Half Day',
    defaultTimeSlot: 'Morning',
    description: 'Sail in a traditional Vezo outrigger pirogue to coral gardens for snorkeling.',
    coordinates: { lat: -23.1500, lng: 43.6167 },
    isPredefined: true
  },

  // West Circuit (Baobabs, Kirindy, Tsingy)
  {
    title: 'Sunset at Avenue of the Baobabs',
    category: 'Excursion',
    region: 'Morondava',
    duration: '2 hours',
    defaultTimeSlot: 'Evening',
    description: 'Golden hour silhouette viewing and photography along Madagascar’s iconic baobab alley.',
    coordinates: { lat: -20.2509, lng: 44.4184 },
    isPredefined: true
  },
  {
    title: 'Sunrise Photography at Avenue of the Baobabs',
    category: 'Excursion',
    region: 'Morondava',
    duration: '2 hours',
    defaultTimeSlot: 'Morning',
    description: 'Early morning soft-light session among centuries-old Adansonia grandidieri trees.',
    coordinates: { lat: -20.2509, lng: 44.4184 },
    isPredefined: true
  },
  {
    title: 'Kirindy Reserve Fossa & Night Safari',
    category: 'Wildlife',
    region: 'Morondava',
    duration: 'Half Day',
    defaultTimeSlot: 'Evening',
    description: 'Dry deciduous forest safari tracking Madagascar’s elusive fossa and nocturnal lemurs.',
    coordinates: { lat: -20.0672, lng: 44.6578 },
    isPredefined: true
  },
  {
    title: 'Grand Tsingy de Bemaraha Guided Expedition',
    category: 'National Park',
    region: 'Tsingy',
    duration: 'Full Day',
    defaultTimeSlot: 'Morning',
    description: 'Via ferrata trails, suspension bridges, and caves across UNESCO karst limestone pinnacles.',
    coordinates: { lat: -18.6700, lng: 44.7167 },
    isPredefined: true
  },
  {
    title: 'Manambolo River Gorge Pirogue Trip',
    category: 'Excursion',
    region: 'Tsingy',
    duration: 'Half Day',
    defaultTimeSlot: 'Morning',
    description: 'Paddle through limestone canyons, stalactite caves, and ancestral Vazimba cliff tombs.',
    coordinates: { lat: -19.1460, lng: 44.7900 },
    isPredefined: true
  },

  // East Circuit (Andasibe, Sainte-Marie)
  {
    title: 'Peyrieras Reptile & Chameleon Reserve',
    category: 'Wildlife',
    region: 'Andasibe',
    duration: '1-2 hours',
    defaultTimeSlot: 'Morning',
    description: 'Stop along RN2 to photograph colorful chameleons, geckos, and endemic frogs.',
    coordinates: { lat: -18.9219, lng: 47.8828 },
    isPredefined: true
  },
  {
    title: 'Andasibe-Mantadia National Park (Indri Indri Trek)',
    category: 'National Park',
    region: 'Andasibe',
    duration: 'Half Day',
    defaultTimeSlot: 'Morning',
    description: 'Track the largest living lemur, the Indri Indri, and hear its haunting rainforest calls.',
    coordinates: { lat: -18.9369, lng: 48.4192 },
    isPredefined: true
  },
  {
    title: 'Vakona Lemur Island Visit',
    category: 'Wildlife',
    region: 'Andasibe',
    duration: '2 hours',
    defaultTimeSlot: 'Afternoon',
    description: 'Canoe across to Lemur Island for close encounters with bamboo, brown, and ruffed lemurs.',
    coordinates: { lat: -18.8919, lng: 48.4317 },
    isPredefined: true
  },
  {
    title: 'Andasibe Night Walk',
    category: 'Wildlife',
    region: 'Andasibe',
    duration: '1-2 hours',
    defaultTimeSlot: 'Evening',
    description: 'Guided evening walk spotting woolly lemurs, chameleons, and tiny nocturnal wildlife.',
    coordinates: { lat: -18.9369, lng: 48.4192 },
    isPredefined: true
  },
  {
    title: 'Whale Watching Boat Excursion',
    category: 'Wildlife',
    region: 'Sainte-Marie',
    duration: 'Half Day',
    defaultTimeSlot: 'Morning',
    description: 'Seasonal humpback whale watching expedition with marine naturalist guide.',
    coordinates: { lat: -16.9000, lng: 49.8833 },
    isPredefined: true
  },

  // North Circuit (Nosy Be, Diego Suarez, Ankarana)
  {
    title: 'Nosy Komba & Nosy Tanikely Marine Reserve Tour',
    category: 'Beach & Leisure',
    region: 'Nosy Be',
    duration: 'Full Day',
    defaultTimeSlot: 'Morning',
    description: 'Boat excursion to black lemurs on Nosy Komba and sea turtle snorkeling at Nosy Tanikely.',
    coordinates: { lat: -13.4820, lng: 48.2356 },
    isPredefined: true
  },
  {
    title: 'Nosy Iranja Island Day Excursion',
    category: 'Beach & Leisure',
    region: 'Nosy Be',
    duration: 'Full Day',
    defaultTimeSlot: 'Morning',
    description: 'Full-day speedboat escape to the iconic white sandbar connecting two tropical islands.',
    coordinates: { lat: -13.5917, lng: 47.8167 },
    isPredefined: true
  },
  {
    title: 'Lokobe Nature Reserve Guided Visit',
    category: 'National Park',
    region: 'Nosy Be',
    duration: 'Half Day',
    defaultTimeSlot: 'Morning',
    description: 'Traditional pirogue paddle and primary rainforest hike in Nosy Be’s protected reserve.',
    coordinates: { lat: -13.4044, lng: 48.3292 },
    isPredefined: true
  },
  {
    title: 'Ankarana National Park Tsingy & Caves Hike',
    category: 'National Park',
    region: 'Ankarana',
    duration: 'Full Day',
    defaultTimeSlot: 'Morning',
    description: 'Explore northern limestone Tsingy formations, bat caves, and crowned lemur habitats.',
    coordinates: { lat: -12.9333, lng: 49.1333 },
    isPredefined: true
  },
  {
    title: 'Amber Mountain National Park Waterfall Trek',
    category: 'National Park',
    region: 'Diego Suarez',
    duration: 'Full Day',
    defaultTimeSlot: 'Morning',
    description: 'Cool cloud-forest trek to sacred waterfalls, crater lakes, and Brookesia leaf chameleons.',
    coordinates: { lat: -12.5269, lng: 49.1731 },
    isPredefined: true
  },
  {
    title: 'Red Tsingy (Tsingy Rouge) Sunset Excursion',
    category: 'Excursion',
    region: 'Diego Suarez',
    duration: 'Half Day',
    defaultTimeSlot: 'Afternoon',
    description: '4x4 drive to sculpted red laterite sandstone chimneys glowing in late afternoon light.',
    coordinates: { lat: -12.6425, lng: 49.4978 },
    isPredefined: true
  },
  {
    title: 'Private Sunset & Malagasy Tasting Dinner',
    category: 'Dining',
    region: 'General',
    duration: 'Evening',
    defaultTimeSlot: 'Evening',
    description: 'Curated local culinary experience featuring Malagasy specialties and fresh seafood.',
    isPredefined: true
  }
];

module.exports = DEFAULT_MADAGASCAR_ACTIVITIES;
