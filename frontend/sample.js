// A sample recipe in exactly the shape the Strands agent returns, so the UI can be shown without AWS.
window.ANDAAZ_SAMPLE = {
  title: "Gajar ka Halwa",
  title_native: "गाजर का हलवा",
  story: "Every December, when the red Delhi carrots arrive, Dadi takes out the heavy kadhai and doesn't let anyone else stir. This is her halwa: slow, patient, and finished only when the ghee tells her it's ready.",
  serves: "6–8",
  total_time: "about 1 hr 30 min",
  ingredients: [
    { name: "Red carrots (lal gajar)", andaaz: "ek kilo, mota kaddukas", measure: "1 kg, coarsely grated", confidence: "said", note: "Winter red carrots are sweeter and juicier than orange ones." },
    { name: "Full-fat milk (doodh)", andaaz: "do glass", measure: "2 cups (500 ml)", confidence: "estimated", note: "" },
    { name: "Ghee", andaaz: "thoda sa… phir aur thoda", measure: "4 tbsp, added in two parts", confidence: "estimated", note: "" },
    { name: "Sugar (cheeni)", andaaz: "ek katori, swaad anusaar", measure: "3/4 cup", confidence: "estimated", note: "Add only after the milk has dried." },
    { name: "Khoya (mawa)", andaaz: "itna", measure: "about 1/2 cup, crumbled", confidence: "guess", note: "She showed the amount with her hand." },
    { name: "Green cardamom (elaichi)", andaaz: "5-6 daane, kuti hui", measure: "5–6 pods, crushed", confidence: "said", note: "" },
    { name: "Cashews & almonds (kaju-badam)", andaaz: "ek mutthi", measure: "about 1/3 cup, chopped", confidence: "estimated", note: "" },
  ],
  steps: [
    { title: "Warm the ghee", instruction: "Heat 2 tbsp ghee in a heavy kadhai on medium heat. Add the grated carrots.", dadi_quote: "Pehle kadhai garam karo, thoda sa ghee daalo… haan bas itna.", dadi_quote_tr: "First heat the kadhai, add a little ghee… yes, just this much.", cues: [{ sense: "sound", text: "a soft sizzle when the carrots go in" }], start_seconds: 34, duration: "1 min", moment_index: null },
    { title: "Roast the carrots", instruction: "Stir and roast until the raw smell goes and the carrots soften and shrink a little.", dadi_quote: "Kachchi khushboo jaani chahiye, tab doodh daalna.", dadi_quote_tr: "The raw smell must go, only then add the milk.", cues: [{ sense: "smell", text: "raw carrot smell turns sweet" }, { sense: "look", text: "carrots wilt and turn a shade darker" }], start_seconds: 92, duration: "8–10 min", moment_index: 0 },
    { title: "Cook in milk", instruction: "Pour in the milk. Cook on medium-low, stirring every few minutes and scraping the sides, until all the milk is absorbed.", dadi_quote: "Ab dheemi aanch pe chhod do, beech beech mein chalate raho, chipakna nahi chahiye.", dadi_quote_tr: "Now leave it on a low flame, keep stirring now and then; it mustn't stick.", cues: [{ sense: "look", text: "no milk pools when you push the carrots aside" }, { sense: "sound", text: "bubbling quietens to a gentle crackle" }], start_seconds: 215, duration: "35–45 min", moment_index: null },
    { title: "Sugar goes in last", instruction: "Add the sugar. It will loosen the halwa again; keep stirring until it thickens back.", dadi_quote: "Cheeni daaloge to paani chhodegi, ghabrana nahi.", dadi_quote_tr: "When you add sugar it will let out water, don't panic.", cues: [{ sense: "look", text: "turns wet and glossy, then dries again" }], start_seconds: 1840, duration: "10 min", moment_index: null },
    { title: "Khoya and the second ghee", instruction: "Crumble in the khoya and add the remaining 2 tbsp ghee. Roast until the halwa comes together and leaves the sides of the pan.", dadi_quote: "Jab ghee kinare se alag dikhne lage, samjho ho gaya.", dadi_quote_tr: "When the ghee starts separating at the edges, it's done.", cues: [{ sense: "look", text: "ghee separates and shines at the edges" }, { sense: "look", text: "deep orange-red, almost maroon" }, { sense: "touch", text: "a spoonful holds its shape" }], start_seconds: 2410, duration: "8–10 min", moment_index: 1 },
    { title: "Finish with elaichi and nuts", instruction: "Stir in the crushed cardamom and most of the nuts. Garnish with the rest. Serve warm.", dadi_quote: "Elaichi aakhir mein, warna khushboo ud jaati hai.", dadi_quote_tr: "Cardamom at the end, otherwise the fragrance flies away.", cues: [{ sense: "smell", text: "cardamom fragrance fills the kitchen" }], start_seconds: 2795, duration: "2 min", moment_index: null },
  ],
  dadi_tips: [
    "Mota kaddukas — fine grating turns it into paste.",
    "Kadhai bhaari honi chahiye, patli kadhai mein lag jaata hai.",
    "Halwa ko jaldi mat karo. Dheemi aanch hi asli masala hai.",
  ],
  category: "sweet",
  allergens: ["Milk / dairy", "Ghee", "Cashews & almonds (tree nuts)"],
  healthier: [
    "Use 1/2 cup sugar and add 4-5 chopped dates with the khoya; the carrots are already sweet.",
    "Roast in 2 tbsp ghee instead of 4, and use toned milk; cook a little longer to thicken.",
  ],
  nutrition: { calories: "about 380 kcal", protein: "8 g", carbs: "48 g", fat: "18 g", fiber: "3 g", sugar: "36 g",
    highlights: ["Carrots give lots of vitamin A", "Milk and khoya add calcium and protein", "Rich and sweet: a small bowl is enough"] },
  dish_en: "Gajar ka halwa",
  ask_dadi: [
    "How much khoya is “itna”? She showed it with her hand — roughly half a cup?",
    "Do you ever add a splash of milk at the end if it looks dry?",
    "Which shop do the best carrots come from, and how do you pick them?",
  ],
  transcript: [
    "[00:34 = 34s] (hi-IN) Pehle kadhai garam karo, thoda sa ghee daalo, haan bas itna.",
    "[01:32 = 92s] (hi-IN) Kachchi khushboo jaani chahiye, tab doodh daalna.",
    "[03:35 = 215s] (hi-IN) Ab dheemi aanch pe chhod do, beech beech mein chalate raho.",
    "[30:40 = 1840s] (hi-IN) Cheeni daaloge to paani chhodegi, ghabrana nahi.",
    "[40:10 = 2410s] (hi-IN) Jab ghee kinare se alag dikhne lage, samjho ho gaya.",
    "[46:35 = 2795s] (en-IN) Cardamom at the end, otherwise the smell goes away.",
  ],
};
window.ANDAAZ_SAMPLE_META = {
  cook: "Dadi",
  moments: [
    { t: 120, note: "Colour after roasting" },
    { t: 2440, note: "Ghee leaving the sides — this is 'done'" },
  ],
};
