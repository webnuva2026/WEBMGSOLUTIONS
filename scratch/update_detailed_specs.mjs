import dotenv from 'dotenv';
dotenv.config();

const BASE_URL_CLOUD = 'https://webmgsolutions.onrender.com';
const BASE_URL_LOCAL = 'http://localhost:4000';

// Specs database mapping by normalized model name
const SPECS_MAP = {
  // --- LENOVO LAPTOPS ---
  'ideapad slim 3 15irh10': [
    { atributo: 'Procesador', valor: 'Intel Core i5-13420H hasta 4.6GHz' },
    { atributo: 'Memoria RAM', valor: '16GB DDR5' },
    { atributo: 'Almacenamiento', valor: '512GB SSD NVMe' },
    { atributo: 'Pantalla', valor: '15.3" WUXGA IPS' }
  ],
  'ideapad slim 3 15iwc11': [
    { atributo: 'Procesador', valor: 'Intel Core 5 320' },
    { atributo: 'Memoria RAM', valor: '8GB DDR5' },
    { atributo: 'Almacenamiento', valor: '512GB SSD' },
    { atributo: 'Pantalla', valor: '15.3" WUXGA IPS' }
  ],
  'ideapad slim 5 14imh10': [
    { atributo: 'Procesador', valor: 'Intel Core Ultra 9 185H' },
    { atributo: 'Memoria RAM', valor: '16GB RAM' },
    { atributo: 'Almacenamiento', valor: '512GB SSD' },
    { atributo: 'Pantalla', valor: '14" WUXGA' }
  ],
  'ideapad 5 2-in-1 14ahp11': [
    { atributo: 'Procesador', valor: 'AMD Ryzen 7 250' },
    { atributo: 'Memoria RAM', valor: '16GB DDR5' },
    { atributo: 'Almacenamiento', valor: '512GB SSD' },
    { atributo: 'Pantalla', valor: '14" WUXGA IPS táctil' }
  ],
  'v15 g4 amn': [
    { atributo: 'Procesador', valor: 'AMD Ryzen 3 7320U' },
    { atributo: 'Memoria RAM', valor: '8GB LPDDR5' },
    { atributo: 'Almacenamiento', valor: '256GB SSD' },
    { atributo: 'Pantalla', valor: '15.6" FHD' }
  ],
  'v15 g4 abp': [
    { atributo: 'Procesador', valor: 'AMD Ryzen 5 7430U' },
    { atributo: 'Memoria RAM', valor: '16GB DDR4' },
    { atributo: 'Almacenamiento', valor: '512GB SSD NVMe' },
    { atributo: 'Pantalla', valor: '15.6" FHD' }
  ],
  'v15 g5 irl': [
    { atributo: 'Procesador', valor: 'Intel Core i3-1315U' },
    { atributo: 'Memoria RAM', valor: '8GB DDR5' },
    { atributo: 'Almacenamiento', valor: '512GB SSD NVMe' },
    { atributo: 'Pantalla', valor: '15.6" FHD TN' }
  ],
  'v15 g5 irl core i5': [
    { atributo: 'Procesador', valor: 'Intel Core i5-13420H' },
    { atributo: 'Memoria RAM', valor: '16GB DDR5' },
    { atributo: 'Almacenamiento', valor: '512GB SSD NVMe' },
    { atributo: 'Pantalla', valor: '15.6" FHD TN' }
  ],
  'thinkpad e14 gen 7': [
    { atributo: 'Procesador', valor: 'Intel Core Ultra 5 225U' },
    { atributo: 'Memoria RAM', valor: '16GB DDR5' },
    { atributo: 'Almacenamiento', valor: '512GB SSD' },
    { atributo: 'Pantalla', valor: '14" WUXGA IPS' }
  ],
  'thinkpad e16 gen 3': [
    { atributo: 'Procesador', valor: 'Intel Core Ultra 5 225U' },
    { atributo: 'Memoria RAM', valor: '16GB DDR5' },
    { atributo: 'Almacenamiento', valor: '512GB SSD' },
    { atributo: 'Pantalla', valor: '16" WUXGA IPS' }
  ],
  'thinkpad t14 gen 6': [
    { atributo: 'Procesador', valor: 'Intel Core Ultra 7 255U' },
    { atributo: 'Memoria RAM', valor: '16GB RAM' },
    { atributo: 'Almacenamiento', valor: '1TB SSD' },
    { atributo: 'Pantalla', valor: '14" WUXGA IPS' }
  ],
  'thinkbook 16 g9 irl': [
    { atributo: 'Procesador', valor: 'Intel Core 5 210H' },
    { atributo: 'Memoria RAM', valor: '16GB DDR5' },
    { atributo: 'Almacenamiento', valor: '1TB SSD NVMe' },
    { atributo: 'Pantalla', valor: '16" WUXGA IPS' }
  ],
  'loq 15irx9': [
    { atributo: 'Procesador', valor: 'Intel Core i5-13450HX' },
    { atributo: 'Memoria RAM', valor: '16GB DDR5' },
    { atributo: 'Almacenamiento', valor: '512GB SSD' },
    { atributo: 'Tarjeta Gráfica', valor: 'NVIDIA GeForce RTX 3050 6GB' },
    { atributo: 'Pantalla', valor: '15.6" FHD IPS' }
  ],
  'loq 15arp10e': [
    { atributo: 'Procesador', valor: 'AMD Ryzen 7 7735HS' },
    { atributo: 'Memoria RAM', valor: '16GB DDR5' },
    { atributo: 'Almacenamiento', valor: '512GB SSD' },
    { atributo: 'Tarjeta Gráfica', valor: 'NVIDIA GeForce RTX 3050 6GB' },
    { atributo: 'Pantalla', valor: '15.6" FHD 144Hz' }
  ],
  'legion 5 15ahp10': [
    { atributo: 'Procesador', valor: 'AMD Ryzen 7 260' },
    { atributo: 'Memoria RAM', valor: '16GB DDR5' },
    { atributo: 'Almacenamiento', valor: '1TB SSD' },
    { atributo: 'Tarjeta Gráfica', valor: 'NVIDIA GeForce RTX 5060' },
    { atributo: 'Pantalla', valor: '15.3" WUXGA 165Hz' }
  ],

  // --- HP LAPTOPS ---
  '15-fd0253la': [
    { atributo: 'Procesador', valor: 'Intel Core i5-1334U' },
    { atributo: 'Memoria RAM', valor: '8GB RAM' },
    { atributo: 'Almacenamiento', valor: '512GB SSD' },
    { atributo: 'Pantalla', valor: '15.6" FHD' }
  ],
  '15-fc0371la': [
    { atributo: 'Procesador', valor: 'AMD Ryzen 7 7730U' },
    { atributo: 'Memoria RAM', valor: '16GB DDR4' },
    { atributo: 'Almacenamiento', valor: '512GB SSD' },
    { atributo: 'Pantalla', valor: '15.6" FHD' }
  ],
  '15-fc0374la': [
    { atributo: 'Procesador', valor: 'AMD Ryzen 7 7730U' },
    { atributo: 'Memoria RAM', valor: '16GB DDR4' },
    { atributo: 'Almacenamiento', valor: '512GB SSD' },
    { atributo: 'Pantalla', valor: '15.6" FHD IPS' }
  ],
  '15-fd2352la': [
    { atributo: 'Procesador', valor: 'Intel Core Ultra 5 225U' },
    { atributo: 'Memoria RAM', valor: '16GB RAM' },
    { atributo: 'Almacenamiento', valor: '512GB SSD' },
    { atributo: 'Pantalla', valor: '15.6" FHD' }
  ],
  '250r g10': [
    { atributo: 'Procesador', valor: 'Intel Core 7 150U' },
    { atributo: 'Memoria RAM', valor: '16GB DDR5' },
    { atributo: 'Almacenamiento', valor: '512GB SSD' },
    { atributo: 'Pantalla', valor: '15.6" FHD' }
  ],
  '200 g2a': [
    { atributo: 'Procesador', valor: 'AMD Ryzen 5 220' },
    { atributo: 'Memoria RAM', valor: '16GB DDR5' },
    { atributo: 'Almacenamiento', valor: '512GB SSD' },
    { atributo: 'Pantalla', valor: '16" WUXGA' }
  ],
  'elitebook 8 g1i': [
    { atributo: 'Procesador', valor: 'Intel Core Ultra 5 226V' },
    { atributo: 'Memoria RAM', valor: '16GB DDR5' },
    { atributo: 'Almacenamiento', valor: '512GB SSD' },
    { atributo: 'Pantalla', valor: '14" WUXGA' }
  ],
  'probook 440 g11': [
    { atributo: 'Procesador', valor: 'Intel Core Ultra 5 125U' },
    { atributo: 'Memoria RAM', valor: '16GB DDR5' },
    { atributo: 'Almacenamiento', valor: '512GB SSD' },
    { atributo: 'Pantalla', valor: '14" FHD' }
  ],
  'victus 15-fb3019la': [
    { atributo: 'Procesador', valor: 'AMD Ryzen 7 7445HS' },
    { atributo: 'Memoria RAM', valor: '8GB DDR5' },
    { atributo: 'Almacenamiento', valor: '512GB SSD' },
    { atributo: 'Tarjeta Gráfica', valor: 'NVIDIA GeForce RTX 3050 6GB' },
    { atributo: 'Pantalla', valor: '15.6" FHD' }
  ],
  'victus 15-fa2035la': [
    { atributo: 'Procesador', valor: 'Intel Core i5-13420H' },
    { atributo: 'Memoria RAM', valor: '8GB DDR4' },
    { atributo: 'Almacenamiento', valor: '512GB SSD' },
    { atributo: 'Tarjeta Gráfica', valor: 'NVIDIA GeForce RTX 3050 6GB' },
    { atributo: 'Pantalla', valor: '15.6" FHD IPS' }
  ],
  'victus 15-fa2013la': [
    { atributo: 'Procesador', valor: 'Intel Core i5-13420H' },
    { atributo: 'Memoria RAM', valor: '16GB RAM' },
    { atributo: 'Almacenamiento', valor: '512GB SSD' },
    { atributo: 'Tarjeta Gráfica', valor: 'NVIDIA GeForce RTX 3050' },
    { atributo: 'Pantalla', valor: '15.6" FHD 144Hz' }
  ],
  'omen 17 db1001la': [
    { atributo: 'Procesador', valor: 'AMD Ryzen AI 7 350' },
    { atributo: 'Memoria RAM', valor: '16GB RAM' },
    { atributo: 'Almacenamiento', valor: '1TB SSD' },
    { atributo: 'Tarjeta Gráfica', valor: 'NVIDIA GeForce RTX 5050 8GB' },
    { atributo: 'Pantalla', valor: '17"' }
  ],
  'zbook 8 g1i': [
    { atributo: 'Procesador', valor: 'Intel Core Ultra 7 255H' },
    { atributo: 'Memoria RAM', valor: '32GB RAM' },
    { atributo: 'Almacenamiento', valor: '1TB SSD' },
    { atributo: 'Pantalla', valor: '14" WUXGA' }
  ],

  // --- ASUS LAPTOPS ---
  'vivobook 15 x1504va': [
    { atributo: 'Procesador', valor: 'Intel Core 5 120U' },
    { atributo: 'Memoria RAM', valor: '8GB DDR5' },
    { atributo: 'Almacenamiento', valor: '512GB SSD' },
    { atributo: 'Pantalla', valor: '15.6" FHD' }
  ],
  'vivobook 15 x1504ma': [
    { atributo: 'Procesador', valor: 'Intel Core 5 320' },
    { atributo: 'Memoria RAM', valor: '8GB DDR5' },
    { atributo: 'Almacenamiento', valor: '512GB SSD' },
    { atributo: 'Pantalla', valor: '15.6" FHD' }
  ],
  'vivobook 16 x1605va': [
    { atributo: 'Procesador', valor: 'Intel Core 7 150U' },
    { atributo: 'Memoria RAM', valor: '16GB DDR4' },
    { atributo: 'Almacenamiento', valor: '512GB SSD' },
    { atributo: 'Pantalla', valor: '16" WUXGA' }
  ],
  'vivobook 16 x1605vap': [
    { atributo: 'Procesador', valor: 'Intel Core 9 270H' },
    { atributo: 'Memoria RAM', valor: '16GB RAM' },
    { atributo: 'Almacenamiento', valor: '512GB SSD' },
    { atributo: 'Pantalla', valor: '16" WUXGA' }
  ],
  'expertbook pm3606chap': [
    { atributo: 'Procesador', valor: 'AMD Ryzen 7 8840HS' },
    { atributo: 'Memoria RAM', valor: '16GB DDR5' },
    { atributo: 'Almacenamiento', valor: '512GB SSD' },
    { atributo: 'Pantalla', valor: '16" WUXGA IPS' }
  ],
  'expertbook p1 p1503': [
    { atributo: 'Procesador', valor: 'Intel Core 7 240H' },
    { atributo: 'Memoria RAM', valor: '16GB RAM' },
    { atributo: 'Almacenamiento', valor: '512GB SSD' },
    { atributo: 'Pantalla', valor: '15.6" FHD' }
  ],
  'zenbook 14 oled': [
    { atributo: 'Procesador', valor: 'Intel Core Ultra 7' },
    { atributo: 'Memoria RAM', valor: '16GB LPDDR5X' },
    { atributo: 'Almacenamiento', valor: '1TB SSD' },
    { atributo: 'Pantalla', valor: '14" OLED' }
  ],
  'tuf gaming f16 fx607': [
    { atributo: 'Procesador', valor: 'Intel Core 5 205H' },
    { atributo: 'Memoria RAM', valor: '8GB DDR5' },
    { atributo: 'Almacenamiento', valor: '512GB SSD' },
    { atributo: 'Tarjeta Gráfica', valor: 'NVIDIA GeForce RTX 3050 6GB' },
    { atributo: 'Pantalla', valor: '16" WUXGA 144Hz' }
  ],
  'tuf gaming a15': [
    { atributo: 'Procesador', valor: 'AMD Ryzen 7 7435HS' },
    { atributo: 'Memoria RAM', valor: '16GB DDR5' },
    { atributo: 'Almacenamiento', valor: '512GB SSD' },
    { atributo: 'Tarjeta Gráfica', valor: 'NVIDIA GeForce RTX 4050 6GB' },
    { atributo: 'Pantalla', valor: '15.6" FHD 144Hz' }
  ],
  'rog strix g16': [
    { atributo: 'Procesador', valor: 'Intel Core i7-14650HX' },
    { atributo: 'Memoria RAM', valor: '16GB DDR5' },
    { atributo: 'Almacenamiento', valor: '1TB SSD' },
    { atributo: 'Tarjeta Gráfica', valor: 'NVIDIA GeForce RTX 4060 8GB' },
    { atributo: 'Pantalla', valor: '16" FHD+ 165Hz' }
  ],
  'rog zephyrus g14': [
    { atributo: 'Procesador', valor: 'AMD Ryzen 9' },
    { atributo: 'Memoria RAM', valor: '32GB RAM' },
    { atributo: 'Almacenamiento', valor: '1TB SSD' },
    { atributo: 'Tarjeta Gráfica', valor: 'NVIDIA GeForce RTX 4060' },
    { atributo: 'Pantalla', valor: '14" OLED' }
  ],
  'rog strix scar 16': [
    { atributo: 'Procesador', valor: 'Intel Core i9' },
    { atributo: 'Memoria RAM', valor: '32GB DDR5' },
    { atributo: 'Almacenamiento', valor: '1TB SSD' },
    { atributo: 'Tarjeta Gráfica', valor: 'NVIDIA GeForce RTX 4080' },
    { atributo: 'Pantalla', valor: '16" Mini LED' }
  ],

  // --- DELL LAPTOPS ---
  'inspiron 15 3530': [
    { atributo: 'Procesador', valor: 'Intel Core i5-1334U' },
    { atributo: 'Memoria RAM', valor: '8GB DDR4' },
    { atributo: 'Almacenamiento', valor: '512GB SSD' },
    { atributo: 'Pantalla', valor: '15.6" FHD' }
  ],
  'inspiron 15 3535': [
    { atributo: 'Procesador', valor: 'AMD Ryzen 5 7530U' },
    { atributo: 'Memoria RAM', valor: '16GB DDR4' },
    { atributo: 'Almacenamiento', valor: '512GB SSD' },
    { atributo: 'Pantalla', valor: '15.6" FHD' }
  ],
  'dell pro 15 essential pv15250': [
    { atributo: 'Procesador', valor: 'Intel Core i5-1334U' },
    { atributo: 'Memoria RAM', valor: '16GB RAM' },
    { atributo: 'Almacenamiento', valor: '512GB SSD' },
    { atributo: 'Pantalla', valor: '15.6" FHD 120Hz' }
  ],
  'dell pro 14 pc14250': [
    { atributo: 'Procesador', valor: 'Intel Core 5 120U' },
    { atributo: 'Memoria RAM', valor: '16GB RAM' },
    { atributo: 'Almacenamiento', valor: '512GB SSD' },
    { atributo: 'Pantalla', valor: '14" FHD+' }
  ],
  'latitude 5450': [
    { atributo: 'Procesador', valor: 'Intel Core Ultra 5 135U' },
    { atributo: 'Memoria RAM', valor: '16GB DDR5' },
    { atributo: 'Almacenamiento', valor: '512GB SSD' },
    { atributo: 'Pantalla', valor: '14" FHD' }
  ],
  'xps 13': [
    { atributo: 'Procesador', valor: 'Intel Core Ultra 7' },
    { atributo: 'Memoria RAM', valor: '16GB LPDDR5X' },
    { atributo: 'Almacenamiento', valor: '512GB SSD' },
    { atributo: 'Pantalla', valor: '13.4" FHD+' }
  ],
  'g15 5530': [
    { atributo: 'Procesador', valor: 'Intel Core i7-13650HX' },
    { atributo: 'Memoria RAM', valor: '16GB DDR5' },
    { atributo: 'Almacenamiento', valor: '1TB SSD' },
    { atributo: 'Tarjeta Gráfica', valor: 'NVIDIA GeForce RTX 4060 8GB' },
    { atributo: 'Pantalla', valor: '15.6" FHD 165Hz' }
  ],

  // --- MSI LAPTOPS ---
  'modern 14 c13m': [
    { atributo: 'Procesador', valor: 'Intel Core i5-1335U' },
    { atributo: 'Memoria RAM', valor: '8GB DDR4' },
    { atributo: 'Almacenamiento', valor: '512GB SSD' },
    { atributo: 'Pantalla', valor: '14" FHD IPS' }
  ],
  'modern 15 b13m': [
    { atributo: 'Procesador', valor: 'Intel Core i7-1355U' },
    { atributo: 'Memoria RAM', valor: '16GB DDR4' },
    { atributo: 'Almacenamiento', valor: '512GB SSD' },
    { atributo: 'Pantalla', valor: '15.6" FHD' }
  ],
  'thin 15 b13ve': [
    { atributo: 'Procesador', valor: 'Intel Core i7-13620H' },
    { atributo: 'Memoria RAM', valor: '16GB DDR4' },
    { atributo: 'Almacenamiento', valor: '512GB SSD' },
    { atributo: 'Tarjeta Gráfica', valor: 'NVIDIA GeForce RTX 4050 6GB' },
    { atributo: 'Pantalla', valor: '15.6" FHD IPS 144Hz' }
  ],
  'cyborg 15 a13ve': [
    { atributo: 'Procesador', valor: 'Intel Core i7-13620H' },
    { atributo: 'Memoria RAM', valor: '16GB DDR5' },
    { atributo: 'Almacenamiento', valor: '512GB SSD' },
    { atributo: 'Tarjeta Gráfica', valor: 'NVIDIA GeForce RTX 4050 6GB' },
    { atributo: 'Pantalla', valor: '15.6" FHD 144Hz' }
  ],
  'katana 15 b13v': [
    { atributo: 'Procesador', valor: 'Intel Core i7-13620H' },
    { atributo: 'Memoria RAM', valor: '16GB DDR5' },
    { atributo: 'Almacenamiento', valor: '1TB SSD' },
    { atributo: 'Tarjeta Gráfica', valor: 'NVIDIA GeForce RTX 4060 8GB' },
    { atributo: 'Pantalla', valor: '15.6" FHD 144Hz' }
  ],
  'stealth 16 studio': [
    { atributo: 'Procesador', valor: 'Intel Core i7' },
    { atributo: 'Memoria RAM', valor: '32GB DDR5' },
    { atributo: 'Almacenamiento', valor: '1TB SSD' },
    { atributo: 'Tarjeta Gráfica', valor: 'NVIDIA GeForce RTX 4070' },
    { atributo: 'Pantalla', valor: '16" QHD+' }
  ],

  // --- ACER LAPTOPS ---
  'aspire lite al15-52p-51uh': [
    { atributo: 'Procesador', valor: 'Intel Core i5-1334U' },
    { atributo: 'Memoria RAM', valor: '16GB DDR5' },
    { atributo: 'Almacenamiento', valor: '512GB SSD' },
    { atributo: 'Pantalla', valor: '15.6" FHD IPS' }
  ],
  'aspire 3 a315': [
    { atributo: 'Procesador', valor: 'Intel Core i5-1235U' },
    { atributo: 'Memoria RAM', valor: '8GB DDR4' },
    { atributo: 'Almacenamiento', valor: '512GB SSD' },
    { atributo: 'Pantalla', valor: '15.6" FHD' }
  ],
  'aspire 5 a515': [
    { atributo: 'Procesador', valor: 'Intel Core i5-1335U' },
    { atributo: 'Memoria RAM', valor: '16GB DDR5' },
    { atributo: 'Almacenamiento', valor: '512GB SSD' },
    { atributo: 'Pantalla', valor: '15.6" FHD IPS' }
  ],
  'aspire go 15': [
    { atributo: 'Procesador', valor: 'Intel Core i3-N305' },
    { atributo: 'Memoria RAM', valor: '8GB RAM' },
    { atributo: 'Almacenamiento', valor: '256GB SSD' },
    { atributo: 'Pantalla', valor: '15.6" FHD' }
  ],
  'swift go 14': [
    { atributo: 'Procesador', valor: 'Intel Core Ultra 5 125H' },
    { atributo: 'Memoria RAM', valor: '16GB LPDDR5' },
    { atributo: 'Almacenamiento', valor: '512GB SSD' },
    { atributo: 'Pantalla', valor: '14" OLED' }
  ],
  'nitro v 15': [
    { atributo: 'Procesador', valor: 'Intel Core i5-13420H' },
    { atributo: 'Memoria RAM', valor: '16GB DDR5' },
    { atributo: 'Almacenamiento', valor: '512GB SSD' },
    { atributo: 'Tarjeta Gráfica', valor: 'NVIDIA GeForce RTX 4050 6GB' },
    { atributo: 'Pantalla', valor: '15.6" FHD 144Hz' }
  ],
  'nitro 16': [
    { atributo: 'Procesador', valor: 'AMD Ryzen 7 7840HS' },
    { atributo: 'Memoria RAM', valor: '16GB DDR5' },
    { atributo: 'Almacenamiento', valor: '1TB SSD' },
    { atributo: 'Tarjeta Gráfica', valor: 'NVIDIA GeForce RTX 4060 8GB' },
    { atributo: 'Pantalla', valor: '16" WUXGA' }
  ],
  'predator helios neo 16': [
    { atributo: 'Procesador', valor: 'Intel Core i7-14650HX' },
    { atributo: 'Memoria RAM', valor: '16GB DDR5' },
    { atributo: 'Almacenamiento', valor: '1TB SSD' },
    { atributo: 'Tarjeta Gráfica', valor: 'NVIDIA GeForce RTX 4060 8GB' },
    { atributo: 'Pantalla', valor: '16" WQXGA' }
  ],

  // --- TEROS MONITORES ---
  'te-1916s': [
    { atributo: 'Pantalla', valor: '19.5" HD TN' },
    { atributo: 'Tasa de Refresco', valor: '75Hz' },
    { atributo: 'Tiempo de Respuesta', valor: '5ms' },
    { atributo: 'Puertos', valor: 'HDMI, VGA, Audio Out' },
    { atributo: 'Audio', valor: 'Parlantes integrados' }
  ],
  'te-2130cs': [
    { atributo: 'Pantalla', valor: '21.5" FHD IPS' },
    { atributo: 'Tasa de Refresco', valor: '100Hz' },
    { atributo: 'Tiempo de Respuesta', valor: '5ms' },
    { atributo: 'Puertos', valor: 'HDMI, VGA' },
    { atributo: 'Color', valor: 'Negro' }
  ],
  'te-2415s': [
    { atributo: 'Pantalla', valor: '23.8" FHD IPS' },
    { atributo: 'Tasa de Refresco', valor: '120Hz' },
    { atributo: 'Tiempo de Respuesta', valor: '1ms' },
    { atributo: 'Puertos', valor: 'HDMI, DisplayPort' },
    { atributo: 'Color', valor: 'Negro' }
  ],
  'te-2402s': [
    { atributo: 'Pantalla', valor: '23.8" FHD VA (Curvo)' },
    { atributo: 'Tasa de Refresco', valor: '100Hz' },
    { atributo: 'Tiempo de Respuesta', valor: '1ms' },
    { atributo: 'Puertos', valor: 'HDMI, VGA' },
    { atributo: 'Color', valor: 'Negro' }
  ],
  'te-2417s': [
    { atributo: 'Pantalla', valor: '23.8" FHD IPS' },
    { atributo: 'Tasa de Refresco', valor: '144Hz' },
    { atributo: 'Tiempo de Respuesta', valor: '1ms' },
    { atributo: 'Puertos', valor: 'HDMI, DisplayPort, Audio Out' },
    { atributo: 'Audio', valor: 'Parlantes integrados' }
  ],
  'te-2476g': [
    { atributo: 'Pantalla', valor: '23.8" FHD VA (Curvo Gaming)' },
    { atributo: 'Tasa de Refresco', valor: '180Hz' },
    { atributo: 'Tiempo de Respuesta', valor: '1ms' },
    { atributo: 'Puertos', valor: 'HDMI, DisplayPort, USB, Audio Out' },
    { atributo: 'Color', valor: 'Negro' }
  ],
  'te-2714s': [
    { atributo: 'Pantalla', valor: '27" FHD IPS' },
    { atributo: 'Tasa de Refresco', valor: '144Hz' },
    { atributo: 'Tiempo de Respuesta', valor: '1ms' },
    { atributo: 'Puertos', valor: 'HDMI, DisplayPort, Audio Out' },
    { atributo: 'Color', valor: 'Negro' }
  ],
  'te-2732s': [
    { atributo: 'Pantalla', valor: '27" FHD VA (Curvo)' },
    { atributo: 'Tasa de Refresco', valor: '100Hz' },
    { atributo: 'Tiempo de Respuesta', valor: '1ms' },
    { atributo: 'Puertos', valor: 'HDMI, DisplayPort' },
    { atributo: 'Color', valor: 'Negro' }
  ],
  'te-2734s': [
    { atributo: 'Pantalla', valor: '27" FHD VA (Curvo)' },
    { atributo: 'Tasa de Refresco', valor: '144Hz' },
    { atributo: 'Tiempo de Respuesta', valor: '1ms' },
    { atributo: 'Puertos', valor: 'HDMI, DisplayPort, Audio Out' }
  ],
  'te-2767g': [
    { atributo: 'Pantalla', valor: '27" QHD VA (Curvo Gaming)' },
    { atributo: 'Tasa de Refresco', valor: '180Hz' },
    { atributo: 'Tiempo de Respuesta', valor: '1ms' },
    { atributo: 'Puertos', valor: 'HDMI, DisplayPort, Audio Out' },
    { atributo: 'Color', valor: 'Negro' }
  ],

  // --- LENOVO MONITORES ---
  'l24-4e': [
    { atributo: 'Pantalla', valor: '21.5" FHD IPS (1920x1080)' },
    { atributo: 'Tasa de Refresco', valor: '100Hz' },
    { atributo: 'Puertos', valor: 'HDMI, VGA' }
  ],

  // --- MICRONICS MATRIX MONITORES ---
  'gm27fq - 120hz': [
    { atributo: 'Pantalla', valor: '27" 2K QHD IPS' },
    { atributo: 'Tasa de Refresco', valor: '120Hz' },
    { atributo: 'Tiempo de Respuesta', valor: '1ms' },
    { atributo: 'Puertos', valor: 'HDMI, DisplayPort' },
    { atributo: 'Color', valor: 'Negro' }
  ],
  'gm27fq - 180hz': [
    { atributo: 'Pantalla', valor: '27" 2K QHD IPS' },
    { atributo: 'Tasa de Refresco', valor: '180Hz' },
    { atributo: 'Tiempo de Respuesta', valor: '1ms' },
    { atributo: 'Puertos', valor: 'HDMI, DisplayPort' },
    { atributo: 'Color', valor: 'Negro' }
  ]
};

async function syncTarget(baseUrl, label) {
  console.log(`\n🚀 Sincronizando especificaciones detalladas en ${label} (${baseUrl})...`);

  // Login
  const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'superadmin@mgsolutions.pe', password: 'CambiarEsto2026!' })
  });
  const loginData = await loginRes.json();
  if (!loginData.success || !loginData.token) {
    console.warn(`No se pudo loguear en ${label}:`, loginData);
    return;
  }
  const token = loginData.token;

  // Get all models
  const modelosRes = await fetch(`${baseUrl}/api/modelos`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  const modelosData = await modelosRes.json();
  const modelos = modelosData.modelos || [];
  console.log(`Encontrados ${modelos.length} modelos en ${label}.`);

  let actualizados = 0;
  for (const m of modelos) {
    const key = m.nombre.trim().toLowerCase();
    const specs = SPECS_MAP[key];

    if (specs) {
      const updateRes = await fetch(`${baseUrl}/api/modelos/${m.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          marcaId: m.marcaId,
          nombre: m.nombre,
          descripcion: m.descripcion,
          caracteristicas: specs
        })
      });
      const updateData = await updateRes.json();
      if (updateData.success) {
        actualizados++;
      } else {
        console.error(`Error actualizando ${m.nombre} (${m.id}):`, updateData);
      }
    } else {
      console.log(`(Sin mapeo directo: "${m.nombre}")`);
    }
  }

  console.log(`✅ ${label}: ${actualizados} modelos actualizados con especificaciones técnicas detalladas.`);
}

async function run() {
  await syncTarget(BASE_URL_CLOUD, 'RENDER CLOUD');
  try {
    await syncTarget(BASE_URL_LOCAL, 'LOCAL BACKEND');
  } catch (err) {
    console.log('Local no activo o error local:', err.message);
  }
}

run().catch(console.error);

