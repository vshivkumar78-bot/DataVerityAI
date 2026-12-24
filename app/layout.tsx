import type { Metadata } from 'next';
import './chat.css';

export const metadata: Metadata = {
  title: 'DataVerityAI | Build. Automate. Validate.',
  description: 'End-to-End IT Solutions for US Banks, Credit Unions, and Fintechs.'
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
	<html lang="en">
	  <body>{children}</body>
	</html>
  );
}
