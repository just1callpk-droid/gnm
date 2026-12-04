import { footerHtml } from './generated/footer';
import { CapturedHtml } from './html';

export function StoreFooter() {
  return (
    <footer>
      <CapturedHtml html={footerHtml} />
    </footer>
  );
}
