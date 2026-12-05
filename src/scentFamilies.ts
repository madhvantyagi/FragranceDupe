// Editorial families for the blend view. Match specific accords before broader ingredients.
const families = [
  { name: 'Floral', terms: /\b(rose|roses|jasmine|jasmin|neroli|violet|orris|iris|geranium|ylang|floral|flowers?|blossoms?|bloom|tuberose|lily|lilies|peony|magnolia|heliotrope|freesia|gardenia|orchid|osmanthus|narcissus|mimosa|mimose|honeysuckle|cyclamen|lilac|frangipani|lotus|hyacinth|hedione|petalia|hibiscus|carnation|marigold|sweet pea|wisteria|hawthorn|champaca|immortelle)\b/ },
  { name: 'Citrus', terms: /\b(citrus|citruses|bergamot|orange|lemon|mandarin|grapefruit|lime|tangerine|citron|yuzu|clementine|pomelo|kumquat|cedrat|bigarade)\b/ },
  { name: 'Spicy', terms: /\b(spices?|spicy|pepper|peppercorns?|saffron|cardamom|cardamon|cinnamon|ginger|nutmeg|coriander|cloves?|cumin|caraway|anise|allspice|fennel|turmeric|pimento|cassia|paprika)\b/ },
  { name: 'Sweet', terms: /\b(vanilla|vanille|vanillin|tonka|caramel|honey|praline|sugar|coffee|almond|marshmallow|cacao|cocoa|chocolate|hazelnut|pistachio|cream|milk|custard|candy|gourmand|meringue|licorice|liquorice|coumarin|maltol|buttercream|toffee|maple|chestnut|rum|cognac|whiskey|liquor|beeswax)\b/ },
  { name: 'Fruity', terms: /\b(fruit|fruits|fruity|pear|peach|raspberry|currants?|blackcurrant|cassis|apple|pineapple|plum|cherry|fig|coconut|apricot|melon|watermelon|mango|strawberry|litchi|lychee|berries|blackberry|blueberry|passionfruit|rhubarb|pomegranate|dates?|banana|nectarine|grapes?|cranberry|guava|quince|davana)\b/ },
  { name: 'Woody', terms: /\b(woods?|woody|woodsy|patchouli|sandalwood|vetiver|vetyver|cedar|cedarwood|agarwood|oud|rosewood|cashmeran|cashmere|amberwood|akigalawood|cypress|oakmoss|moss|evernyl|birch|oak|papyrus|cypriol|nagarmotha|amyris|ebony|palo santo|iso e super|guaiac|guaiacwood|georgywood|driftwood|mahogany|fir|pine|cade|tobacco)\b/ },
  { name: 'Green & fresh', terms: /\b(green|fresh|leaves|leaf|lavender|lavandin|mint|peppermint|sage|rosemary|basil|tea|petitgrain|galbanum|juniper|artemisia|thyme|angelica|tarragon|mate|chamomile|aquatic|marine|sea|seaweed|salt|mineral|water|watery|ozonic|aldehydes?|grass|shiso|ivy|hay|calone|eucalyptus|myrtle|verbena|herbal|bamboo|cucumber)\b/ },
  { name: 'Amber & resin', terms: /\b(amber|ambery|benzoin|labdanum|incense|frankincense|myrrh|myrhh|styrax|elemi|opoponax|balsam|resins?|olibanum|cistus|tolu|opopanax|mastic|smoke|smoky)\b/ },
  { name: 'Musk & leather', terms: /\b(musks?|musky|leather|suede|ambergris|ambroxan|ambrozan|ambrox|ambrofix|ambrette|civet|castoreum|cetalox|animalic|ambrettolide|helvetolide)\b/ },
];
const other = { name: 'Other' };
const exceptions = new Map(Object.entries({
  'violet leaf': 'Green & fresh', 'fig leaf': 'Green & fresh', 'fig leaves': 'Green & fresh',
  'blackcurrant leaves': 'Green & fresh', 'jasmine tea': 'Green & fresh',
  'lemon verbena': 'Green & fresh', 'rose pepper': 'Spicy',
  'rose wood': 'Woody', 'green apple': 'Fruity', 'orange blossom': 'Floral',
  'balsam fir': 'Woody', 'fir balsam': 'Woody', 'rock rose': 'Amber & resin',
}));

export function noteFamily(key: string) {
  const override = exceptions.get(key);
  return families.find(family => override ? family.name === override : family.terms.test(key)) ?? other;
}
