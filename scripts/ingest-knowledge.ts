import fs from 'node:fs/promises';
import path from 'node:path';
import pdfParse from 'pdf-parse';
import { Pinecone } from '@pinecone-database/pinecone';
import { OpenAIEmbeddings } from '@langchain/openai';

function chunks(text: string, size = 900) {
  const clean = text.replace(/\s+/g, ' ').trim();
  const result: string[] = [];
  for (let index = 0; index < clean.length; index += size) {
	result.push(clean.slice(index, index + size));
  }
  return result;
}

async function main() {
  if (!process.env.OPENAI_API_KEY) throw new Error('OPENAI_API_KEY is required');
  if (!process.env.PINECONE_API_KEY) throw new Error('PINECONE_API_KEY is required');
  if (!process.env.PINECONE_INDEX) throw new Error('PINECONE_INDEX is required');

  const sources: { name: string; text: string }[] = [];
  sources.push({ name: 'knowledge-base.txt', text: await fs.readFile(path.join(process.cwd(), 'knowledge-base.txt'), 'utf8') });

  const pdfDirectory = path.join(process.cwd(), 'knowledge');
  try {
	const files = await fs.readdir(pdfDirectory);
	for (const file of files.filter((name) => name.toLowerCase().endsWith('.pdf'))) {
	  const buffer = await fs.readFile(path.join(pdfDirectory, file));
	  const parsed = await pdfParse(buffer);
	  sources.push({ name: file, text: parsed.text });
	}
  } catch {}

  const embeddings = new OpenAIEmbeddings({ model: 'text-embedding-3-small' });
  const pinecone = new Pinecone({ apiKey: process.env.PINECONE_API_KEY });
  const namespace = process.env.PINECONE_NAMESPACE || 'website';
  const index = pinecone.index(process.env.PINECONE_INDEX).namespace(namespace);

  let count = 0;
  for (const source of sources) {
	const pieces = chunks(source.text);
	for (let pieceIndex = 0; pieceIndex < pieces.length; pieceIndex++) {
	  const text = pieces[pieceIndex];
	  const vector = await embeddings.embedQuery(text);
	  await index.upsert([{ id: `${source.name}-${pieceIndex}`, values: vector, metadata: { text, source: source.name } }]);
	  count += 1;
	}
  }

  console.log(`Indexed ${count} knowledge chunks into Pinecone namespace '${namespace}'.`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
