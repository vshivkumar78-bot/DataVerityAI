import fs from 'node:fs/promises';
import path from 'node:path';
import { MemoryVectorStore } from 'langchain/vectorstores/memory';
import { OpenAIEmbeddings } from '@langchain/openai';
import { Pinecone } from '@pinecone-database/pinecone';

let knowledgeStore: MemoryVectorStore | null = null;

async function getKnowledgeStore(): Promise<MemoryVectorStore | null> {
  if (!process.env.OPENAI_API_KEY) return null;
  if (knowledgeStore) return knowledgeStore;

  const filePath = path.join(process.cwd(), 'knowledge-base.txt');
  const content = await fs.readFile(filePath, 'utf8');
  const documents = content
    .split(/\n+/)
    .map((text) => text.trim())
    .filter((text) => text.length > 20);

  knowledgeStore = await MemoryVectorStore.fromTexts(
    documents,
    documents.map((_, index) => ({ source: 'knowledge-base.txt', chunk: index })),
    new OpenAIEmbeddings({ model: 'text-embedding-3-small' })
  );
  return knowledgeStore;
}

export async function retrieveKnowledge(query: string): Promise<string> {
  try {
    if (process.env.PINECONE_API_KEY && process.env.PINECONE_INDEX && process.env.OPENAI_API_KEY) {
      const pinecone = new Pinecone({ apiKey: process.env.PINECONE_API_KEY });
      const embeddings = new OpenAIEmbeddings({ model: 'text-embedding-3-small' });
      const embedding = await embeddings.embedQuery(query);
      const index = pinecone.index(process.env.PINECONE_INDEX);
      const response = await index.namespace(process.env.PINECONE_NAMESPACE || 'website').query({
        vector: embedding,
        topK: 5,
        includeMetadata: true
      });
      const text = response.matches
        ?.map((match) => match.metadata?.text)
        .filter((value): value is string => typeof value === 'string')
        .join('\n');
      if (text) return text;
    }
    const store = await getKnowledgeStore();
    if (store) {
      const matches = await store.similaritySearch(query, 5);
      return matches.map((match) => match.pageContent).join('\n');
    }

    const content = await fs.readFile(path.join(process.cwd(), 'knowledge-base.txt'), 'utf8');
    const terms = query.toLowerCase().split(/[^a-z0-9]+/).filter((term) => term.length > 3);
    return content
      .split(/\n+/)
      .filter((line) => terms.some((term) => line.toLowerCase().includes(term)))
      .slice(0, 5)
      .join('\n');
  } catch (error) {
    console.error('Knowledge retrieval failed', error);
    return '';
  }
}
