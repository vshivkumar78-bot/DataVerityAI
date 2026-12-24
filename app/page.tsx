import ChatWidget from './ChatWidget';

export default function Home() {
  return (
	<main>
	  <iframe className="site-frame" src="/index.html" title="DataVerityAI website" />
	  <ChatWidget />
	</main>
  );
}
