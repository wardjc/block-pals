/**
 * "Find out" cards: a name and one or two short sentences for every stack he can hold. Real things
 * are true and say how they are made or formed where that is interesting; make-believe things say
 * so plainly. Simple words, British English, never scary. A test checks every stack has one.
 */
export interface Fact {
  name: string;
  fact: string;
}

const MAGIC = "Orlo's magic makes this.";

/** Keyed by the stack's game name (BLOCKS / ITEMS `name`): no imports, so the voice exporter can run this file as it is. */
export const FACTS: Readonly<Record<string, Fact>> = {
  'grass': { name: 'Grass', fact: 'Grass is a plant with lots of tiny roots. The roots hold the dirt together.' },
  'dirt': { name: 'Dirt', fact: 'Dirt is tiny crumbs of rock mixed with old leaves that have rotted. Plants grow their roots in it.' },
  'stone': { name: 'Stone', fact: 'Stone is rock. Many rocks form when melted rock cools down and goes hard.' },
  'wood': { name: 'Wood', fact: 'Wood is the strong stuff inside a tree trunk. Most trees grow a new ring of wood every year.' },
  'leaves': { name: 'Leaves', fact: 'A leaf uses sunlight, air and water to make food for the tree.' },
  'sand': { name: 'Sand', fact: 'Many sandy beaches are made of tiny grains of rock. Waves and wind wear rocks down over a very long time.' },
  'water': { name: 'Water', fact: 'Rain runs into streams and seas. The sun warms the water, and it floats back up into the sky.' },
  'planks': { name: 'Planks', fact: 'Planks are wood that has been sawn into flat boards. People use them to build houses and boats.' },
  'glass': { name: 'Glass', fact: 'Glass is made by heating sand until it melts. As it cools it sets hard, and you can see through it.' },
  'bricks': { name: 'Bricks', fact: 'Bricks are made from wet clay shaped into blocks. They are baked in a very hot oven called a kiln.' },
  'path': { name: 'Path', fact: 'A path is a firm way to walk. Many paths are made from flat stones or packed earth.' },
  'roof': { name: 'Roof', fact: 'A roof keeps the rain off a house. Many roofs are covered with tiles made of baked clay.' },
  'frame': { name: 'Frame', fact: 'A frame goes round a door. It holds the door in place.' },
  'lamp': { name: 'Lamp', fact: 'A lamp makes light so we can see in the dark. Many lamps use electricity.' },
  'soil': { name: 'Soil', fact: 'Soil is dirt that has been dug over until it is loose. Seeds can push their roots into it easily.' },
  'fence': { name: 'Fence', fact: 'A fence is made of posts and rails. It keeps animals safe in their field.' },
  'white wool': { name: 'White wool', fact: 'Wool is the soft coat of a sheep. A farmer trims it off, and the sheep grows a new coat.' },
  'red wool': { name: 'Red wool', fact: 'Red wool has been dyed. Long ago, people made red dye from the roots of a plant called madder.' },
  'blue wool': { name: 'Blue wool', fact: 'Blue wool has been dyed. Long ago, people made blue dye from the leaves of a plant called woad.' },
  'yellow wool': { name: 'Yellow wool', fact: 'Yellow wool has been dyed. Long ago, people made yellow dye from a plant called weld.' },
  'starlight crystal': { name: 'Starlight crystal', fact: `${MAGIC} It is make-believe, and it shines softly like starlight.` },
  'rainbow block': { name: 'Rainbow block', fact: `${MAGIC} It is make-believe, with every colour of the rainbow inside.` },
  'cloud block': { name: 'Cloud block', fact: `${MAGIC} Many real clouds are made of tiny drops of water floating in the sky.` },
  'moon block': { name: 'Moon block', fact: `${MAGIC} The real Moon is a huge ball of rock that goes round the Earth.` },
  'sun block': { name: 'Sun block', fact: `${MAGIC} The real Sun is a giant glowing star, and it warms our Earth.` },
  'dragon scale block': { name: 'Dragon scale block', fact: `${MAGIC} Dragons are make-believe, but their scales would be shiny and strong.` },
  'star block': { name: 'Star block', fact: `${MAGIC} Real stars are very far away, and they twinkle in the night sky.` },
  'magic mirror': { name: 'Magic mirror', fact: `${MAGIC} It is make-believe, and it shimmers like a puddle in the sun.` },
  'honey star': { name: 'Honey star', fact: `${MAGIC} It is make-believe, and it is the colour of golden honey.` },
  'mint star': { name: 'Mint star', fact: `${MAGIC} It is make-believe, and it is pale green like mint leaves.` },
  'berry star': { name: 'Berry star', fact: `${MAGIC} It is make-believe, and it is rosy pink like ripe berries.` },
  'sky star': { name: 'Sky star', fact: `${MAGIC} It is make-believe, and it is blue like a sunny sky.` },
  'lilac star': { name: 'Lilac star', fact: `${MAGIC} It is make-believe, and it is soft purple like lilac flowers.` },
  'peach star': { name: 'Peach star', fact: `${MAGIC} It is make-believe, and it is soft orange like a ripe peach.` },
  'meadow star': { name: 'Meadow star', fact: `${MAGIC} It is make-believe, and it is bright green like a summer meadow.` },
  'pearl star': { name: 'Pearl star', fact: `${MAGIC} Real pearls grow slowly inside oysters in the sea.` },
  'glowing mushroom': { name: 'Glowing mushroom', fact: 'A few real mushrooms glow in the dark. This one is make-believe, and it lights up the cave.' },
  'blue crystal': { name: 'Blue crystal', fact: 'Some real crystals grow slowly as minerals in water join together. This glowing blue one is make-believe.' },
  'pink crystal': { name: 'Pink crystal', fact: 'Many real crystals grow slowly inside rocks. This glowing pink one is make-believe.' },
  'green crystal': { name: 'Green crystal', fact: 'Some real crystals are green, like the gem called emerald. This glowing green one is make-believe.' },
  'mossy bricks': { name: 'Mossy bricks', fact: 'Moss is a tiny soft plant. It likes to grow on old bricks in damp, shady places.' },
  'open chest': { name: 'Open chest', fact: 'A chest is a strong box with a lid. People use chests to keep treasure safe.' },
  'ruin crystal': { name: 'Ruin crystal', fact: 'This glowing crystal is make-believe. It comes from the old hideout.' },
  'bread': { name: 'Bread', fact: 'Bread is made from flour and water, then baked. Yeast makes tiny bubbles that help it rise.' },
  'cake': { name: 'Cake', fact: 'Cake is often made with flour, eggs, butter and sugar. The mixture goes soft and fluffy in the oven.' },
  'biscuit': { name: 'Biscuit', fact: 'Biscuits are small flat bakes. They go crisp as they cool down.' },
  'coin': { name: 'Coin', fact: 'Coins are small pieces of metal used to buy things. People have used coins for thousands of years.' },
  'wheat seeds': { name: 'Wheat seeds', fact: 'Plant a wheat seed in soil. With water and sun, it grows into tall wheat.' },
  'carrot seeds': { name: 'Carrot seeds', fact: 'Carrot seeds are very tiny. A carrot is a root, so it grows down into the soil.' },
  'potato seeds': { name: 'Potato seeds', fact: 'A real seed potato is a piece of potato with little buds. New potatoes grow from it under the ground.' },
  'apple sapling': { name: 'Apple sapling', fact: 'A sapling is a baby tree. An apple tree takes a few years to grow its first apples.' },
  'apple': { name: 'Apple', fact: 'Apple trees grow pretty blossom. Bees visit the flowers, and later the flowers become apples.' },
  'carrot': { name: 'Carrot', fact: 'A carrot is a root that grows under the ground. Carrots can be orange, purple or yellow.' },
  'potato': { name: 'Potato', fact: 'Potatoes grow under the ground. They hold food that the potato plant saves up.' },
  'wheat': { name: 'Wheat', fact: 'Wheat is a grass with seeds called grains. Grains are ground into flour, and flour is made into bread.' },
  'egg': { name: 'Egg', fact: "A hen's body makes an egg in about a day. The hard shell is the last part to form." },
  'milk': { name: 'Milk', fact: 'Cows make milk to feed their calves. Farmers collect some, and it can be made into cheese or butter.' },
  'wool': { name: 'Wool', fact: 'Wool is the soft, warm coat of a sheep. It is cleaned and spun into yarn for knitting.' },
  'bubble blaster': { name: 'Bubble blaster', fact: 'This blaster is make-believe. Real bubbles are soapy water wrapped round a puff of air, so they are round.' },
  'magic wand': { name: 'Magic wand', fact: `${MAGIC} It is make-believe, and it sparkles when you use it.` },
  'water squirter': { name: 'Water squirter', fact: 'A squirter pushes water out through a tiny hole, so it shoots a long way. Only squirt things that like it!' },
  'gem': { name: 'Gem', fact: 'Many gems form deep underground over millions of years. People polish them until they sparkle.' },
  'cloud': { name: 'Cloud', fact: 'This cloud is make-believe, so you can walk on it. Many real clouds are made of tiny drops of water.' },
  'amber': { name: 'Amber', fact: 'Amber is sticky tree sap that went hard over millions of years. It glows like honey.' },
  'fossil stone': { name: 'Fossil stone', fact: 'A fossil is the shape of a very old plant or animal left in rock.' },
  'speckled shell': { name: 'Speckled shell', fact: 'Many bird eggs have speckles on the shell. The spots can help them to hide.' },
  'fern block': { name: 'Fern block', fact: 'Ferns are very old plants. Ferns grew on Earth when dinosaurs were about.' },
  'bucket': { name: 'Bucket', fact: 'A bucket carries water. Its handle helps you lift it.' },
  'full bucket': { name: 'Full bucket', fact: 'Water is runny and takes the shape of the bucket. It flows downhill.' },
  'Diamond': { name: 'Diamond', fact: 'Most diamonds formed deep under the ground, long, long ago. Volcanoes carried them up near the top.' },
};

export function factFor(stackName: string): Fact | null {
  return Object.hasOwn(FACTS, stackName) ? FACTS[stackName] : null;
}

/** What Pip says for a card: the name, then the sentences. One line, one clip. */
export function factSpeech(f: Fact): string {
  return `${f.name}. ${f.fact}`;
}

/** Every line the cards can speak (for the voice exporter and the clip tests). */
export function factLines(): string[] {
  return Object.values(FACTS).map(factSpeech);
}
