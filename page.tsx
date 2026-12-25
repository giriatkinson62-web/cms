import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import { cache } from 'react';
import { ArticleView } from '@/components/ArticleView';
import { toPlain } from '@/lib/inline';
import { fetchArticle } from '@/lib/public';
import { BLOG_PATH, SITE_NAME, absolute, articleUrl } from '@/lib/site';

type Props = { params: Promise<{ slug: string }> };

const load = cache(async (raw: string) => {
  const slug = decodeURIComponent(raw);
  const article = await fetchArticle(slug);
  if (!article) notFound();
  if (article.redirectTo !== undefined) permanentRedirect(`${BLOG_PATH}/${encodeURI(article.redirectTo)}`);
  return article;
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { doc, publishedAt, modifiedAt } = await load((await params).slug);
  const { seo } = doc;
  const title = seo.metaTitle || doc.title;
  const description = seo.metaDescription || undefined;
  const url = seo.canonicalUrl || articleUrl(seo.slug);
  const images = doc.featuredImage.url ? [{ url: absolute(doc.featuredImage.url), alt: doc.featuredImage.alt }] : undefined;
  return {
    title: { absolute: title },
    description,
    keywords: [seo.primaryKeyword, ...seo.secondaryKeywords].filter(Boolean),
    alternates: { canonical: url },
    robots: { index: !seo.noindex, follow: true },
    openGraph: { type: 'article', title, description, url, siteName: SITE_NAME, images, publishedTime: publishedAt, modifiedTime: modifiedAt },
    twitter: { card: images ? 'summary_large_image' : 'summary', title, description, images },
  };
}

/** Escaping "<" stops article text from closing the script tag. */
const JsonLd = ({ data }: { data: object }) => (
  <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }} />
);

export default async function ArticlePage({ params }: Props) {
  const { doc, publishedAt, modifiedAt } = await load((await params).slug);
  const faqs = doc.faqs.filter((f) => f.question.trim() && f.answer.trim());
  const org = { '@type': 'Organization', name: SITE_NAME };
  return (
    <main className="min-h-screen bg-white">
      <JsonLd data={{
        '@context': 'https://schema.org', '@type': 'Article',
        headline: doc.h1, description: doc.seo.metaDescription || undefined,
        image: doc.featuredImage.url ? [absolute(doc.featuredImage.url)] : undefined,
        datePublished: publishedAt, dateModified: modifiedAt, author: org, publisher: org,
        mainEntityOfPage: doc.seo.canonicalUrl || articleUrl(doc.seo.slug),
      }} />
      {doc.seo.faqSchema && !doc.seo.noindex && faqs.length > 0 && (
        <JsonLd data={{
          '@context': 'https://schema.org', '@type': 'FAQPage',
          mainEntity: faqs.map((f) => ({ '@type': 'Question', name: f.question, acceptedAnswer: { '@type': 'Answer', text: toPlain(f.answer) } })),
        }} />
      )}
      <ArticleView doc={doc} />
    </main>
  );
}
