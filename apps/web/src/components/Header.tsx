import Link from 'next/link';

const navigation = ['Flowers', 'Cakes', 'Gifts', 'Personalised Gifts', 'Plants', 'Chocolates', 'Combos', 'Brands'];

export function Header() {
  return (
    <header className="site-header">
      <div className="delivery-strip">Delivering smiles across UAE &amp; beyond</div>
      <div className="header-main">
        <Link className="logo" href="/" aria-label="giftsnmoments home">
          <img className="logo-image" src="/gnm-logo.png" alt="GNM Logo" width="90" height="44" />
        </Link>
        <button className="location" type="button">🇦🇪 <span>Dubai</span>⌄</button>
        <form className="search" action="/search">
          <span aria-hidden="true">⌕</span>
          <input name="q" aria-label="Search gifts" placeholder="Search flowers, cakes and gifts" />
        </form>
        <button className="header-action" type="button">AED⌄</button>
        <button className="header-action" type="button">العربية</button>
        <Link className="header-action" href="/cart">Bag</Link>
        <Link className="header-action" href="/account">Account</Link>
      </div>
      <nav className="navigation" aria-label="Primary navigation">
        {navigation.map((item) => <Link key={item} href={`/collections/${item.toLowerCase().replaceAll(' ', '-')}`}>{item}</Link>)}
      </nav>
    </header>
  );
}
