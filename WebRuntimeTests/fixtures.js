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

module.exports = {
  MARKETPLACE_BROWSE_HTML,
  AUTH_AND_CONSENT_HTML,
};
