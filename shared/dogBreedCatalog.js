function normalizeText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\w\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

const DOG_BREEDS = [
  { value: 'Criollo', searchTerms: ['mestizo', 'sin raza', 'perro criollo', 'criollo colombiano'], icon: null },
  { value: 'Akita', searchTerms: [], icon: null },
  { value: 'Alaskan Malamute', searchTerms: [], icon: null },
  { value: 'American Bully', searchTerms: ['bully'], icon: null },
  { value: 'American Staffordshire Terrier', searchTerms: ['amstaff'], icon: null },
  { value: 'Basenji', searchTerms: [], icon: null },
  { value: 'Basset Hound', searchTerms: [], icon: null },
  { value: 'Beagle', searchTerms: [], icon: null },
  { value: 'Bernes de la Montana', searchTerms: ['boyero de berna', 'bernese mountain dog'], icon: null },
  { value: 'Bichon Frise', searchTerms: ['bichon'], icon: null },
  { value: 'Border Collie', searchTerms: [], icon: null },
  { value: 'Boston Terrier', searchTerms: [], icon: null },
  { value: 'Boxer', searchTerms: [], icon: null },
  { value: 'Bulldog Frances', searchTerms: ['french bulldog'], icon: null },
  { value: 'Bulldog Ingles', searchTerms: ['english bulldog', 'bulldog'], icon: null },
  { value: 'Bull Terrier', searchTerms: [], icon: null },
  { value: 'Cane Corso', searchTerms: [], icon: null },
  { value: 'Cavalier King Charles Spaniel', searchTerms: ['cavalier'], icon: null },
  { value: 'Chihuahua', searchTerms: [], icon: null },
  { value: 'Chow Chow', searchTerms: [], icon: null },
  { value: 'Cocker Spaniel', searchTerms: ['cocker'], icon: null },
  { value: 'Collie', searchTerms: [], icon: null },
  { value: 'Dalmata', searchTerms: ['dalmatian'], icon: null },
  { value: 'Doberman', searchTerms: ['dobermann'], icon: null },
  { value: 'French Poodle', searchTerms: ['poodle', 'caniche'], icon: null },
  { value: 'Fox Terrier', searchTerms: [], icon: null },
  { value: 'Golden Retriever', searchTerms: ['golden'], icon: null },
  { value: 'Gran Danes', searchTerms: ['great dane'], icon: null },
  { value: 'Husky Siberiano', searchTerms: ['husky', 'siberian husky'], icon: null },
  { value: 'Jack Russell Terrier', searchTerms: ['jack russell'], icon: null },
  { value: 'Labrador Retriever', searchTerms: ['labrador'], icon: null },
  { value: 'Lhasa Apso', searchTerms: [], icon: null },
  { value: 'Maltese', searchTerms: ['maltes'], icon: null },
  { value: 'Mastin Napolitano', searchTerms: ['mastiff napolitano'], icon: null },
  { value: 'Mini Pinscher', searchTerms: ['pinscher', 'pincher'], icon: null },
  { value: 'Papillon', searchTerms: [], icon: null },
  { value: 'Pastor Aleman', searchTerms: ['pastor german', 'german shepherd'], icon: null },
  { value: 'Pastor Australiano', searchTerms: ['australian shepherd'], icon: null },
  { value: 'Pastor Belga', searchTerms: ['belgian shepherd'], icon: null },
  { value: 'Pastor Suizo', searchTerms: ['white swiss shepherd'], icon: null },
  { value: 'Pekines', searchTerms: ['pekines', 'pekingese'], icon: null },
  { value: 'Pembroke Welsh Corgi', searchTerms: ['corgi'], icon: null },
  { value: 'Pitbull', searchTerms: ['pit bull', 'american pit bull terrier'], icon: null },
  { value: 'Pointer Ingles', searchTerms: ['pointer'], icon: null },
  { value: 'Pomerania', searchTerms: ['spitz aleman', 'spitz'], icon: null },
  { value: 'Pug', searchTerms: ['carlino'], icon: null },
  { value: 'Rottweiler', searchTerms: ['rottweiler'], icon: null },
  { value: 'Samoyedo', searchTerms: ['samoyed'], icon: null },
  { value: 'San Bernardo', searchTerms: ['saint bernard'], icon: null },
  { value: 'Schnauzer', searchTerms: ['mini schnauzer'], icon: null },
  { value: 'Setter Irlandes', searchTerms: ['irish setter'], icon: null },
  { value: 'Shar Pei', searchTerms: ['sharpei'], icon: null },
  { value: 'Shiba Inu', searchTerms: [], icon: null },
  {
    value: 'Shih Tzu',
    searchTerms: ['shitzu', 'shit zu', 'shihtzu', 'shitzu', 'shih-tzu', 'shi tzu'],
    icon: null
  },
  { value: 'Teckel', searchTerms: ['dachshund', 'salchicha'], icon: null },
  { value: 'Terranova', searchTerms: ['newfoundland'], icon: null },
  { value: 'Weimaraner', searchTerms: [], icon: null },
  { value: 'West Highland White Terrier', searchTerms: ['westie'], icon: null },
  { value: 'Yorkshire Terrier', searchTerms: ['yorkshire', 'yorkie'], icon: null }
];

const BREED_LOOKUP = new Map();

for (const breed of DOG_BREEDS) {
  BREED_LOOKUP.set(normalizeText(breed.value), breed.value);

  for (const alias of breed.searchTerms) {
    BREED_LOOKUP.set(normalizeText(alias), breed.value);
  }
}

function listDogBreeds() {
  return DOG_BREEDS.map((breed) => ({
    value: breed.value,
    label: breed.value,
    icon: breed.icon
  }));
}

function canonicalizeDogBreed(value) {
  const rawValue = String(value || '').trim();
  if (!rawValue) {
    return null;
  }

  return BREED_LOOKUP.get(normalizeText(rawValue)) || rawValue;
}

function isKnownDogBreed(value) {
  const rawValue = String(value || '').trim();
  if (!rawValue) {
    return false;
  }

  return BREED_LOOKUP.has(normalizeText(rawValue));
}

module.exports = {
  listDogBreeds,
  canonicalizeDogBreed,
  isKnownDogBreed
};
