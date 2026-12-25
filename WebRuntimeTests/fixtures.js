"use strict";

const MARKETPLACE_BROWSE_HTML = `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Facebook Marketplace</title>
  </head>
  <body>
    <header role="banner" data-pagelet="TopNav" id="top-nav">
      <nav role="navigation" aria-label="Facebook" id="fb-global-nav">
        <a id="nav-home" href="/">Home</a>
        <a id="nav-watch" href="/watch/">Watch</a>
        <a id="nav-groups" href="/groups/feed/">Groups</a>
        <a id="nav-gaming" href="/gaming/">Gaming</a>
        <a id="nav-marketplace" href="/marketplace/">Marketplace</a>
      </nav>
      <div role="navigation" aria-label="Account controls and settings" id="account-controls">
        <a id="nav-notifications" href="/notifications">Notifications</a>
        <a id="nav-profile" href="/profile.php?id=10001">Profile</a>
      </div>
    </header>

    <div data-pagelet="BlueBar" id="blue-bar">Legacy BlueBar</div>

    <div id="app-shell">
      <aside aria-label="Marketplace navigation" id="marketplace-sidebar">
        <a id="sidebar-browse" href="/marketplace/">Browse all</a>
        <a id="sidebar-saved" href="/marketplace/you/saved">Saved</a>
        <a id="sidebar-buying" href="/marketplace/you/buying">Buying</a>

        <!-- Marketplace Inbox & Messenger links (hidden in sidebar; routed to standalone Messenger) -->
        <a id="sidebar-inbox" href="/marketplace/inbox"><span>Inbox</span></a>
        <a id="sidebar-inbox-abs" href="https://www.facebook.com/marketplace/inbox/t/12345">Marketplace Inbox</a>
        <a id="sidebar-messages" href="/messages/t/999888">Messages</a>
        <a id="sidebar-messaging" href="/messaging/thread/777">Messaging</a>
        <a id="sidebar-messenger-com" href="https://www.messenger.com/t/555">Messenger Web</a>
        <a id="sidebar-m-me" href="https://m.me/alex.seller">Chat on m.me</a>

        <!-- v1 Selling-only links and prompts -->
        <a id="selling-create" href="/marketplace/create">Create new listing</a>
        <a id="selling-create-item" href="/marketplace/create/item"><span>Sell an item</span></a>
        <a id="selling-create-abs" href="https://www.facebook.com/marketplace/create/vehicle">Sell vehicle</a>
        <a id="selling-dashboard" href="/marketplace/you/selling">Selling</a>
        <button id="selling-create-btn" type="button" aria-label="Create new listing">+ Create new listing</button>
        <div id="selling-dashboard-prompt" aria-label="Seller dashboard">Your selling overview</div>
        <section id="selling-pagelet" data-pagelet="MarketplaceSellingPrompt">Start selling today</section>

        <!-- Non-Marketplace distraction links -->
        <a id="link-home-root" href="/">Feed</a>
        <a id="link-home-php" href="/home.php">Home PHP</a>
        <a id="link-groups" href="/groups/123456789/"><span>Buy/Sell Group</span></a>
        <a id="link-groups-abs" href="https://www.facebook.com/groups/localbuysell/permalink/999/">Group Post</a>
        <a id="link-watch" href="/watch/?v=42">Watch Video</a>
        <a id="link-watch-mobile" href="https://m.facebook.com/watch/">Mobile Watch</a>
        <a id="link-reel" href="/reel/12345">Reel</a>
        <a id="link-reels" href="/reels/">Reels</a>
        <a id="link-gaming" href="/gaming/">Gaming</a>
        <a id="link-friends" href="/friends/">Friends</a>
        <a id="link-stories" href="/stories/98765">Stories</a>
        <a id="link-notifications" href="/notifications/">Notifications</a>
        <a id="link-profile-php" href="/profile.php?id=999">Regular Profile PHP</a>
        <a id="link-regular-profile" href="/jane.doe.42"><span>Regular Profile</span></a>
      </aside>

      <main role="main" id="marketplace-feed">
        <article id="listing-card-1">
          <a id="listing-link-1" href="/marketplace/item/111111111/">
            <span>$120 Standing Desk</span>
          </a>
          <a id="seller-commerce-profile" href="/commerce/profile/999888/">Seller Ratings</a>
          <a id="external-specs-link" href="https://manufacturer.example.com/specs">Manufacturer Specs</a>
          <a
            id="shimmed-external-link"
            href="https://l.facebook.com/l.php?u=https%3A%2F%2Fmanufacturer.example.com%2Fmanual%3Fid%3D7&h=AT0ext"
          >Manual</a>
          <a
            id="shimmed-groups-link"
            href="https://l.facebook.com/l.php?u=https%3A%2F%2Fwww.facebook.com%2Fgroups%2F555555&h=AT0grp"
          >Cross-posted Group</a>
          <a
            id="shimmed-selling-link"
            href="https://lm.facebook.com/l.php?u=https%3A%2F%2Fwww.facebook.com%2Fmarketplace%2Fcreate%2Fitem&h=AT0sell"
          >Shimmed Create</a>
          <a id="deeplink-fb" href="fb://profile/12345">Open in Facebook App</a>
          <a id="deeplink-fbapi" href="fbapi://authorize">FB API</a>
          <a id="deeplink-fbauth2" href="fbauth2://authorize?client_id=1">FB Auth2</a>
          <a id="deeplink-fbshare" href="fbshareextension://share">FB Share</a>
          <a
            id="shimmed-deeplink-fb"
            href="https://l.facebook.com/l.php?u=fb%3A%2F%2Ffeed&h=AT0fb"
          >Shimmed Deep Link</a>
          <a id="messenger-scheme-link" href="fb-messenger://user-thread/12345">Open Messenger App</a>
          <a id="messenger-public-scheme-link" href="fb-messenger-public://user-thread/12345">Open Messenger Public</a>
          <a
            id="shimmed-m-me-link"
            href="https://l.facebook.com/l.php?u=https%3A%2F%2Fm.me%2Fseller.handle&h=AT0mme"
          >Shimmed m.me</a>
          <a
            id="shimmed-messenger-com-link"
            href="https://lm.facebook.com/l.php?u=https%3A%2F%2Fwww.messenger.com%2Ft%2F999&h=AT0msg"
          >Shimmed Messenger</a>
          <a
            id="shimmed-inbox-link"
            href="https://l.facebook.com/l.php?u=https%3A%2F%2Fwww.facebook.com%2Fmarketplace%2Finbox&h=AT0inb"
          >Shimmed Inbox</a>
          <a
            id="shimmed-messenger-scheme-link"
            href="https://l.facebook.com/l.php?u=fb-messenger%3A%2F%2Fuser-thread%2F42&h=AT0fbm"
          >Shimmed fb-messenger</a>
          <a id="ui-hash-anchor" href="#">More options</a>
          <a id="ui-js-anchor" href="javascript:void(0)">Save toggle</a>
        </article>

        <!-- Inline listing quick-message box must remain visible (NOT hidden as floating chat) -->
        <form id="inline-quick-message" aria-label="Send seller a message">
          <input type="text" value="Is this still available?" aria-label="Message to seller" />
          <button type="submit" aria-label="Send">Send</button>
        </form>
      </main>
    </div>

    <!-- Floating web chat docks & "New message" popups -->
    <div id="chat-dock-mw" data-pagelet="MWChatDock">Floating MW Chat Dock</div>
    <div id="chat-tab" data-pagelet="ChatTab">Chat Tab</div>
    <div id="chat-dock" data-pagelet="ChatDock">Chat Dock</div>
    <div id="messenger-dock" data-pagelet="MessengerDock">Messenger Dock</div>
    <button id="new-message-fab" type="button" aria-label="New message">New message</button>
    <div id="chat-launcher" aria-label="Chat">Chat</div>
    <aside id="chat-complementary" role="complementary" aria-label="Chat with friends">Chat sidebar</aside>
    <div id="new-message-dialog" role="dialog" aria-label="New message popup">Compose new message</div>
  </body>
</html>
`;

const AUTH_AND_CONSENT_HTML = `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Log into Facebook</title>
  </head>
  <body>
    <header role="banner" id="auth-banner">
      <a id="auth-home-link" href="/">Facebook</a>
    </header>
    <main id="auth-main">
      <form id="login-form" action="/login/device-based/regular/login/" method="post">
        <input id="email-input" type="email" name="email" aria-label="Email or phone number" />
        <input id="password-input" type="password" name="pass" aria-label="Password" />
        <input id="twofa-code" type="text" name="approvals_code" aria-label="Login code" />
        <button id="login-submit" type="submit">Log In</button>
      </form>
      <div id="cookie-dialog" role="dialog" aria-label="Allow the use of cookies">
        <p>Allow essential and optional cookies?</p>
        <button id="accept-cookies" type="button">Allow all cookies</button>
      </div>
    </main>
  </body>
</html>
`;

const MARKETPLACE_FEED_GRID_HTML = `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=1024" />
    <title>Facebook Marketplace — Browse</title>
    <style>
      .fb-desktop-shell { display: flex; min-width: 1200px; }
      .fb-desktop-main { min-width: 1080px; }
      .fb-desktop-wrapper { min-width: 1080px; width: 1080px; }
      .fb-desktop-grid { display: flex; flex-wrap: wrap; min-width: 1040px; }
      .fb-desktop-card { width: 260px; }
      .fb-desktop-thumb-box { width: 260px; height: 200px; }
      .fb-spa-split { display: flex; flex-direction: row; min-width: 1000px; }
      .fb-spa-info { width: 360px; }
      .fb-spa-media { flex: 1; }
    </style>
  </head>
  <body>
    <header role="banner" data-pagelet="TopNav" id="top-nav">
      <nav role="navigation" aria-label="Facebook">
        <a href="/">Home</a>
        <a href="/marketplace/">Marketplace</a>
      </nav>
    </header>

    <div id="desktop-shell" class="fb-desktop-shell">
      <aside aria-label="Marketplace navigation" id="marketplace-sidebar">
        <a href="/marketplace/">Browse all</a>
        <a href="/marketplace/you/saved">Saved</a>
        <a id="sidebar-item-shortcut" href="/marketplace/item/999000111/">Recently viewed item</a>
      </aside>

      <main role="main" id="marketplace-feed-main" class="fb-desktop-main">
        <div id="desktop-feed-wrapper" class="fb-desktop-wrapper">
          <div id="feed-grid" class="fb-desktop-grid">
            <article id="grid-card-1" class="fb-desktop-card">
              <a href="/marketplace/item/101010101/">
                <div id="grid-media-box-1" class="fb-desktop-thumb-box">
                  <img id="grid-img-1" src="https://scontent.xx.fbcdn.net/v/desk.jpg" alt="Standing Desk" />
                </div>
                <div>
                  <span id="grid-price-1">$120</span>
                  <span id="grid-title-1">Standing Desk - Solid Oak 60 inch</span>
                  <span id="grid-loc-1">Austin, TX</span>
                </div>
              </a>
            </article>

            <article id="grid-card-2" class="fb-desktop-card">
              <a href="/marketplace/item/202020202/">
                <div id="grid-media-box-2" class="fb-desktop-thumb-box">
                  <img id="grid-img-2" src="https://scontent.xx.fbcdn.net/v/chair.jpg" alt="Office Chair" />
                </div>
                <div>
                  <span id="grid-price-2">$85</span>
                  <span id="grid-old-price-2">$130</span>
                  <span id="grid-title-2">Ergonomic Mesh Office Chair</span>
                  <span id="grid-loc-2">Round Rock, TX</span>
                </div>
              </a>
            </article>

            <article id="grid-card-3" class="fb-desktop-card">
              <a href="/marketplace/item/303030303/">
                <div id="grid-media-box-3" class="fb-desktop-thumb-box">
                  <img id="grid-img-3" src="https://scontent.xx.fbcdn.net/v/boxes.jpg" alt="Moving Boxes" />
                </div>
                <div>
                  <span id="grid-price-3">Free</span>
                  <span id="grid-title-3">Moving Boxes (20 count)</span>
                  <span id="grid-loc-3">Cedar Park, TX</span>
                </div>
              </a>
            </article>

            <article id="grid-card-4" class="fb-desktop-card">
              <a href="/marketplace/item/404040404/">
                <div id="grid-media-box-4" class="fb-desktop-thumb-box">
                  <img id="grid-img-4" src="https://scontent.xx.fbcdn.net/v/bike.jpg" alt="Hybrid Bike" />
                </div>
              </a>
              <div>
                <a href="/marketplace/item/404040404/">
                  <span id="grid-price-4">$1,250</span>
                  <span id="grid-title-4">2021 Trek FX3 Hybrid Bike</span>
                </a>
                <span id="grid-loc-4">Austin, TX</span>
              </div>
            </article>

            <div id="feed-spinner" role="progressbar">Loading more listings...</div>
          </div>
        </div>
      </main>
    </div>
  </body>
</html>
`;

const MARKETPLACE_LISTING_DETAIL_HTML = `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=1280" />
    <title>Mid-Century Oak Dresser — Facebook Marketplace</title>
    <style>
      .fb-detail-main { min-width: 1180px; }
      .fb-detail-outer { min-width: 1180px; width: 1180px; }
      .fb-detail-split { display: flex; flex-direction: row; min-width: 1120px; height: 900px; overflow: hidden; }
      .fb-detail-media { flex: 1; min-width: 680px; height: 900px; }
      .fb-detail-info { width: 360px; min-width: 360px; height: 900px; overflow-y: auto; }
    </style>
  </head>
  <body>
    <header role="banner" data-pagelet="TopNav" id="top-nav">
      <nav role="navigation" aria-label="Facebook">
        <a href="/">Home</a>
        <a href="/marketplace/">Marketplace</a>
      </nav>
    </header>

    <main role="main" id="detail-main" class="fb-detail-main">
      <div id="detail-outer-wrapper" class="fb-detail-outer">
        <div id="detail-split-container" class="fb-detail-split">
          <button type="button" id="detail-close-btn" aria-label="Close">Close</button>

          <section id="detail-media-pane" class="fb-detail-media">
            <figure>
              <img
                id="detail-hero-img"
                src="https://scontent.xx.fbcdn.net/v/dresser-1.jpg"
                alt="Mid-Century Oak Dresser"
              />
            </figure>
            <button type="button" aria-label="Previous photo">Previous</button>
            <button type="button" aria-label="Next photo">Next</button>
          </section>

          <section id="detail-info-pane" class="fb-detail-info">
            <h1 id="detail-title">Mid-Century Oak Dresser</h1>
            <div id="detail-price">$275</div>
            <p id="detail-description">
              Solid oak 6-drawer dresser in excellent condition. Pickup near downtown Austin.
            </p>
            <div id="detail-seller">
              <img
                id="detail-seller-avatar"
                src="https://scontent.xx.fbcdn.net/v/avatar.jpg"
                width="40"
                height="40"
                alt="Alex Rivera"
              />
              <a id="detail-seller-profile-link" href="/commerce/profile/999888/">
                Alex Rivera · 4.9 (34 ratings)
              </a>
            </div>
            <div id="detail-actions">
              <button id="detail-save-btn" type="button" aria-label="Save">Save</button>
              <button id="detail-share-btn" type="button" aria-label="Share">Share</button>
            </div>
            <form id="detail-quick-message" aria-label="Send seller a message">
              <textarea id="detail-message-input" aria-label="Message to seller">Hi, is this still available?</textarea>
              <button id="detail-message-send" type="submit" aria-label="Send">Send</button>
            </form>
          </section>
        </div>
      </div>
    </main>

    <div id="chat-dock-mw" data-pagelet="MWChatDock">Floating MW Chat Dock</div>
  </body>
</html>
`;

const MARKETPLACE_FILTER_SIDEBAR_HTML = `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=1280" />
    <title>Facebook Marketplace — Browse & Filters</title>
    <style>
      .fb-desktop-shell { display: flex; min-width: 1280px; }
      .fb-desktop-sidebar { width: 360px; min-width: 360px; position: static; }
      .fb-desktop-main { flex: 1; min-width: 900px; }
      .fb-desktop-grid { display: flex; flex-wrap: wrap; }
      .fb-desktop-card { width: 260px; }
    </style>
  </head>
  <body>
    <header role="banner" data-pagelet="TopNav" id="top-nav">
      <nav role="navigation" aria-label="Facebook" id="fb-global-nav">
        <a href="/">Home</a>
        <a href="/marketplace/">Marketplace</a>
      </nav>
    </header>

    <div id="desktop-shell" class="fb-desktop-shell">
      <aside
        id="marketplace-filter-sidebar"
        role="navigation"
        aria-label="Marketplace navigation and filters"
        class="fb-desktop-sidebar"
      >
        <h1 id="sidebar-heading">Marketplace</h1>

        <div role="search" id="sidebar-search-box">
          <input
            id="sidebar-search-input"
            type="search"
            aria-label="Search Marketplace"
            placeholder="Search Marketplace"
          />
          <button id="sidebar-clear-search" type="button" aria-label="Clear search">Clear</button>
        </div>

        <div id="sidebar-primary-links">
          <a id="sidebar-browse-all" href="/marketplace/">Browse all</a>
          <a id="sidebar-saved-link" href="/marketplace/you/saved">Saved</a>
          <a id="sidebar-inbox-link" href="/marketplace/inbox">Inbox</a>
          <a id="sidebar-messages-link" href="/messages/">Messages</a>
          <a id="sidebar-create-selling" href="/marketplace/create">Create new listing</a>
        </div>

        <section id="sidebar-filters-section" aria-label="Filters">
          <h2>Filters</h2>
          <button
            id="sidebar-location-btn"
            type="button"
            aria-label="Location: Austin, TX · Within 40 miles"
          >
            Austin, TX · Within 40 miles
          </button>
          <div id="sidebar-price-filters">
            <label for="sidebar-min-price">Min</label>
            <input id="sidebar-min-price" type="number" aria-label="Minimum price" placeholder="Min" />
            <label for="sidebar-max-price">Max</label>
            <input id="sidebar-max-price" type="number" aria-label="Maximum price" placeholder="Max" />
          </div>
          <select id="sidebar-sort-select" aria-label="Sort by">
            <option value="recommended">Recommended</option>
            <option value="price_asc">Price: Lowest first</option>
          </select>
          <button id="sidebar-local-pickup-toggle" type="button" aria-pressed="false">
            Local pickup
          </button>
        </section>

        <section id="sidebar-categories-section" aria-label="Categories">
          <h2>Categories</h2>
          <a id="category-vehicles" href="/marketplace/category/vehicles">
            <span>Vehicles</span>
          </a>
          <a id="category-electronics" href="https://www.facebook.com/marketplace/category/electronics">
            <span>Electronics</span>
          </a>
          <a id="category-furniture" href="/marketplace/category/furniture">
            <span>Furniture</span>
          </a>
          <button id="category-garden-btn" type="button">Garden &amp; Outdoor</button>
          <button id="categories-see-all" type="button" aria-expanded="false">See all categories</button>
        </section>
      </aside>

      <main role="main" id="marketplace-feed-main" class="fb-desktop-main">
        <div id="feed-grid" class="fb-desktop-grid">
          <article id="grid-card-1" class="fb-desktop-card">
            <a href="/marketplace/item/101010101/">
              <div id="grid-media-box-1">
                <img id="grid-img-1" src="https://scontent.xx.fbcdn.net/v/desk.jpg" alt="Standing Desk" />
              </div>
              <div>
                <span id="grid-price-1">$120</span>
                <span id="grid-title-1">Standing Desk</span>
              </div>
            </a>
          </article>
          <article id="grid-card-2" class="fb-desktop-card">
            <a href="/marketplace/item/202020202/">
              <div id="grid-media-box-2">
                <img id="grid-img-2" src="https://scontent.xx.fbcdn.net/v/chair.jpg" alt="Office Chair" />
              </div>
              <div>
                <span id="grid-price-2">$85</span>
                <span id="grid-title-2">Office Chair</span>
              </div>
            </a>
          </article>
        </div>
      </main>
    </div>

    <div id="chat-dock-mw" data-pagelet="MWChatDock">Floating MW Chat Dock</div>
  </body>
</html>
`;

module.exports = {
  MARKETPLACE_BROWSE_HTML,
  MARKETPLACE_FEED_GRID_HTML,
  MARKETPLACE_LISTING_DETAIL_HTML,
  MARKETPLACE_FILTER_SIDEBAR_HTML,
  AUTH_AND_CONSENT_HTML,
};
