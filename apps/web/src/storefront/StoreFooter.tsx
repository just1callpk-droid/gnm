import { Element } from 'html-react-parser';
import type { Locale } from '../lib/i18n';
import { footerHtml as arabicFooterHtml } from './generated/ar/footer';
import { footerHtml } from './generated/footer';
import { CapturedHtml, hasClass, textOf, type Replacer } from './html';

/**
 * Store contact details come from the environment (STORE_CONTACT_ADDRESS, STORE_CONTACT_EMAIL,
 * STORE_CONTACT_PHONE). A detail that is not configured is hidden rather than showing the
 * captured site's details.
 */
function contact() {
  const clean = (value: string | undefined) => value?.trim() || undefined;
  return {
    address: clean(process.env.STORE_CONTACT_ADDRESS),
    email: clean(process.env.STORE_CONTACT_EMAIL),
    phone: clean(process.env.STORE_CONTACT_PHONE),
  };
}

const lineClass = 'font-dmSans text-xs leading-4 tracking-normal text-white';

const labels = {
  en: { address: 'Address:', email: 'Email:', support: 'Support:', copyright: 'Copyright', rights: (year: number) => `Copyright © ${year} giftsnmoments. All rights reserved.` },
  ar: { address: 'العنوان:', email: 'البريد الإلكتروني:', support: 'الدعم:', copyright: 'حقوق النشر', rights: (year: number) => `حقوق النشر © ${year} giftsnmoments. جميع الحقوق محفوظة.` },
} satisfies Record<Locale, unknown>;

export function StoreFooter({ locale = 'en' }: { locale?: Locale }) {
  const details = contact();
  const label = labels[locale];
  const contactLine = (label: string, body: React.ReactNode | undefined) =>
    ((node: Element) => {
      if (node.name !== 'div' || !hasClass(node, 'gap-2')) return undefined;
      const paragraph = node.children.find((child): child is Element => child instanceof Element && child.name === 'p');
      if (!paragraph || !textOf(paragraph).trim().startsWith(label)) return undefined;
      if (!body) return null;
      const icon = node.children.find((child): child is Element => child instanceof Element && child.name === 'div');
      return (
        <div className="flex items-center gap-2">
          {icon ? <CapturedIcon node={icon} /> : null}
          <p className={lineClass}>{label} {body}</p>
        </div>
      );
    }) satisfies Replacer;

  const replacers: Replacer[] = [
    contactLine(label.address, details.address),
    contactLine(label.email, details.email ? <a className="hover:underline" href={`mailto:${details.email}`}>{details.email}</a> : undefined),
    contactLine(label.support, details.phone ? (
      <a className="hover:underline" href={`tel:${details.phone.replace(/[^\d+]/g, '')}`}><span dir="ltr">{details.phone}</span></a>
    ) : undefined),
    (node) =>
      node.name === 'p' && textOf(node).trim().startsWith(label.copyright)
        ? <p className="font-dmSans text-xs text-white/60">{label.rights(new Date().getFullYear())}</p>
        : undefined,
  ];
  return (
    <footer>
      <CapturedHtml html={locale === 'ar' ? arabicFooterHtml : footerHtml} replacers={replacers} />
    </footer>
  );
}

function CapturedIcon({ node }: { node: Element }) {
  // Re-render the captured icon wrapper as-is.
  return <CapturedHtml html={serialize(node)} />;
}

function serialize(node: Element): string {
  const attributes = Object.entries(node.attribs).map(([key, value]) => ` ${key}="${value.replace(/"/g, '&quot;')}"`).join('');
  const children = node.children
    .map((child) => (child instanceof Element ? serialize(child) : ''))
    .join('');
  return `<${node.name}${attributes}>${children}</${node.name}>`;
}
