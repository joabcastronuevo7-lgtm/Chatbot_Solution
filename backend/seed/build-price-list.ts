// Builds the PDF price list for the made-up Kanto Threads shop in web/public/sample-shop.
import { createWriteStream } from "node:fs";
import { finished } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import PDFDocument from "pdfkit";

// The built-in PDF fonts have no peso sign, so prices use PHP.
const prices = [
  ["Barkada Hoodie", "PHP 1,450", "PHP 1,300"],
  ["Kalye Shirt", "PHP 650", "PHP 580"],
  ["Bantay Cap", "PHP 480", "PHP 430"],
  ["Palengke Tote", "PHP 390", "PHP 340"],
] as const;
const fees = [
  "Metro Manila delivery costs PHP 100.",
  "Provincial delivery costs PHP 180.",
  "Delivery is free for orders of PHP 2,500 or more.",
  "Pickup in Quezon City is free.",
];

const path = fileURLToPath(new URL("./output/sample-price-list.pdf", import.meta.url));
const pdf = new PDFDocument({
  margin: 56,
  info: { Title: "Kanto Threads sample price list", Subject: "Made-up prices for a chatbot demo" },
});
const output = createWriteStream(path);
pdf.pipe(output);

pdf.font("Helvetica-Bold").fontSize(30).text("Kanto Threads price list");
pdf.moveDown(0.4).font("Helvetica").fontSize(11).text("Sample shop for a chatbot demo. Nothing here is for sale.");
pdf.moveDown(1.6).font("Helvetica-Bold").fontSize(18).text("Products");
for (const [name, one, bulk] of prices) {
  pdf.moveDown(0.6).font("Helvetica-Bold").fontSize(13).text(name);
  pdf.font("Helvetica").fontSize(12).text(`${name} costs ${one} each, or ${bulk} each when you buy 10 or more.`);
}
pdf.moveDown(1.6).font("Helvetica-Bold").fontSize(18).text("Delivery fees");
pdf.moveDown(0.4).font("Helvetica").fontSize(12);
for (const fee of fees) pdf.text(fee, { lineGap: 5 });

pdf.end();
await finished(output);
console.log(path);
