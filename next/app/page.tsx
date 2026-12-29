import { redirect } from 'next/navigation';

/** Opening the website defaults directly to the Customer storefront. */
export default function HomePage() {
  redirect('/customer');
}
