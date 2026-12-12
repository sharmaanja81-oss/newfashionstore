import fs from 'fs';
import path from 'path';

const map = {
  'accesories.jpg': 'accessories-1.jpg',
  'accesories 2.jpg': 'accessories-2.jpg',
  'accesories 3.jpg': 'accessories-3.jpg',
  'accesories 4.jpg': 'accessories-4.jpg',
  'accesories 5.jpg': 'accessories-5.jpg',
  'beauty 1.jpg': 'beauty-1.jpg',
  'beauty 2.jpg': 'beauty-2.jpg',
  'beauty 4.jpg': 'beauty-4.jpg',
  'girl.jpg': 'girl.jpg',
  'home decor 1.jpg': 'home-decor-1.jpg',
  'home decor 2.jpg': 'home-decor-2.jpg',
  'home decor 3.jpg': 'home-decor-3.jpg',
  'home decor 4.jpg': 'home-decor-4.jpg',
  'kurti 1.jpg': 'kurti-1.jpg',
  'kurti 2.jpg': 'kurti-2.jpg',
  'kurti 3.jpg': 'kurti-3.jpg',
  'kurti 4.jpg': 'kurti-4.jpg',
  'kurti 5.jpg': 'kurti-5.jpg',
  'man 1.jpg': 'man-1.jpg',
  'men 2.jpg': 'men-2.jpg',
  'men 3.jpg': 'men-3.jpg',
  'men variable shirt blue.jpg': 'men-variable-shirt-blue.jpg',
  'men variable shirt green.jpg': 'men-variable-shirt-green.jpg',
  'men variable shirt orange.jpg': 'men-variable-shirt-orange.jpg',
  'men variable shirt red.jpg': 'men-variable-shirt-red.jpg',
  'mens wear 1.jpg': 'mens-wear-1.jpg',
  'mens wear 2.jpg': 'mens-wear-2.jpg',
  'mens wear 3.jpg': 'mens-wear-3.jpg',
  'mens wear 4.jpg': 'mens-wear-4.jpg',
  'shoe 1.jpg': 'shoe-1.jpg',
  'shoe 2.jpg': 'shoe-2.jpg',
  'shoe 3.jpg': 'shoe-3.jpg',
  'soe 4.jpg': 'shoe-4.jpg',
  'western wear 1.jpg': 'western-wear-1.jpg',
  'western wear 2.jpg': 'western-wear-2.jpg',
  'western wear 5.jpg': 'western-wear-5.jpg',
  'woman kurti': 'woman-kurti.jpg',
  'woman shoe 1.jpg': 'woman-shoe-1.jpg',
  'woman shoe 2.jpg': 'woman-shoe-2.jpg',
  'woman shoe 3.jpg': 'woman-shoe-3.jpg'
};

const dirs = [
  'assets/products',
  'assets/hanger',
  'assets/brand',
  'css',
  'js',
  'admin/css',
  'admin/js'
];

dirs.forEach(d => {
  if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true });
});

let copied = 0;
for (const [srcName, destName] of Object.entries(map)) {
  const srcPath = path.join('temp_extracted', srcName);
  const destPath = path.join('assets/products', destName);
  if (fs.existsSync(srcPath)) {
    fs.copyFileSync(srcPath, destPath);
    copied++;
  } else {
    console.log('Not found:', srcPath);
  }
}
console.log(`Copied ${copied} images to assets/products`);
