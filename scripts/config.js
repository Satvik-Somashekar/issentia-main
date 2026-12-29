/* The settings you are likely to change. Anything left empty stays off the site. */
export const config = {
  /* Where enquiries are delivered. Paste the form URL from a form service, e.g.
     "https://formspree.io/f/xxxxxxx" or "https://api.web3forms.com/submit".
     While this is empty, the form opens the visitor's email app instead. */
  formEndpoint: "",
  /* Only Web3Forms needs this. */
  formAccessKey: "",

  email: "celebrations@issentiaevents.in",

  /* Digits only, with country code, e.g. "919800000000". Shows the chat button. */
  whatsapp: "",

  /* Link to your Google reviews. Shows "Read all reviews on Google". */
  googleReviews: "",

  /* Client reviews, in their own words and shared with their permission.
     headline: their opening line, shown larger.   message: the rest.
     event and photo (square) are optional. Each review is one card. */
  testimonials: [
    {
      headline: "All the events were amazing!",
      message:
        "Our families and friends had such a wonderful time and everything turned out beautifully. You guys did a fantastic job and we truly appreciate all the effort that went into making our celebrations so special.\n\nWishing you all the very best for your future events! ❤️",
      name: "Apurva Vartika",
      event: "",
      photo: "/assets/img/review-apurva.webp",
    },
  ],
};
