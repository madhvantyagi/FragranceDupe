import { phases } from './layering';
import type { blendProfile } from './layering';

type Stage = ReturnType<typeof blendProfile>[number];
export type NoteRow = Stage['rows'][number];

// Editorial families for the visual index. Match specific accords before broader ingredients.
const families = [
  { name: 'Floral', color: '#ad6574', terms: /\b(rose|roses|jasmine|jasmin|neroli|violet|orris|iris|geranium|ylang|floral|flowers?|blossoms?|bloom|tuberose|lily|lilies|peony|magnolia|heliotrope|freesia|gardenia|orchid|osmanthus|narcissus|mimosa|honeysuckle|cyclamen|lilac|frangipani|lotus|hyacinth|hedione|petalia|hibiscus|carnation)\b/ },
  { name: 'Citrus', color: '#a68528', terms: /\b(citrus|citruses|bergamot|orange|lemon|mandarin|grapefruit|lime|tangerine|citron|yuzu|clementine|pomelo|kumquat|cedrat|bigarade)\b/ },
  { name: 'Spicy', color: '#ad5633', terms: /\b(spices?|spicy|pepper|peppercorns?|saffron|cardamom|cardamon|cinnamon|ginger|nutmeg|coriander|clove|cumin|caraway|anise|allspice|fennel|turmeric)\b/ },
  { name: 'Sweet', color: '#a1744d', terms: /\b(vanilla|vanille|vanillin|tonka|caramel|honey|praline|sugar|coffee|almond|marshmallow|cacao|cocoa|chocolate|hazelnut|pistachio|cream|milk|custard|candy|gourmand|meringue|licorice|coumarin|maltol|buttercream|toffee|maple|chestnut)\b/ },
  { name: 'Fruity', color: '#aa6260', terms: /\b(fruit|fruits|fruity|pear|peach|raspberry|currants?|blackcurrant|cassis|apple|pineapple|plum|cherry|fig|coconut|apricot|melon|mango|strawberry|litchi|lychee|berries|blackberry|blueberry|passionfruit|rhubarb|pomegranate|dates?|banana|nectarine|grapes?|cranberry|guava|quince)\b/ },
  { name: 'Woody', color: '#88684e', terms: /\b(woods?|woody|woodsy|patchouli|sandalwood|vetiver|cedar|cedarwood|agarwood|oud|rosewood|cashmeran|amberwood|akigalawood|cypress|oakmoss|moss|birch|oak|papyrus|cypriol|amyris|ebony|palo santo|iso e super)\b/ },
  { name: 'Green & fresh', color: '#647b54', terms: /\b(green|fresh|leaves|leaf|lavender|lavandin|mint|peppermint|sage|rosemary|basil|tea|petitgrain|galbanum|juniper|artemisia|thyme|angelica|tarragon|mate|chamomile|aquatic|marine|sea|water|watery|ozonic|aldehydes?|grass|shiso|ivy|hay|calone)\b/ },
  { name: 'Amber & resin', color: '#a77536', terms: /\b(amber|ambery|benzoin|labdanum|incense|frankincense|myrrh|styrax|elemi|opoponax|balsam|resins?|olibanum|cistus|tolu|opopanax)\b/ },
  { name: 'Musk & leather', color: '#807283', terms: /\b(musks?|musky|leather|suede|ambergris|ambroxan|ambrox|ambrette|civet|castoreum|cetalox|animalic|ambrettolide|helvetolide)\b/ },
];
const other = { name: 'Other', color: '#857e70' };
const exceptions = new Map(Object.entries({
  'violet leaf': 'Green & fresh', 'fig leaf': 'Green & fresh', 'fig leaves': 'Green & fresh',
  'blackcurrant leaves': 'Green & fresh', 'jasmine tea': 'Green & fresh',
  'lemon verbena': 'Green & fresh', 'rose pepper': 'Spicy',
  'rose wood': 'Woody', 'green apple': 'Fruity', 'orange blossom': 'Floral',
  'balsam fir': 'Woody', 'rock rose': 'Amber & resin',
}));

export function noteFamily(key: string) {
  const override = exceptions.get(key);
  return families.find(family => override ? family.name === override : family.terms.test(key)) ?? other;
}

export function scentMap(profile: Stage[]) {
  const distinct = new Map<string, Set<number>>();
  const groups = [...families, other].map(({ name, color }) => ({
    name, color, mentions: 0, cells: phases.map((): NoteRow[] => []),
    bottles: Array.from({ length: 3 }, (): NoteRow[] => []),
  }));
  const byName = new Map(groups.map(group => [group.name, group]));
  profile.forEach((stage, index) => {
    for (const row of stage.rows) {
      const group = byName.get(noteFamily(row.key).name)!;
      group.cells[index].push(row);
      const bottles = distinct.get(row.key) ?? new Set<number>();
      for (const slot of row.slots) {
        if (!bottles.has(slot)) {
          group.mentions++;
          group.bottles[slot].push(row);
        }
        bottles.add(slot);
      }
      distinct.set(row.key, bottles);
    }
  });
  return {
    groups: groups.filter(group => group.mentions).sort((a, b) => b.mentions - a.mentions),
    unique: distinct.size,
    shared: [...distinct.values()].filter(bottles => bottles.size > 1).length,
  };
}
