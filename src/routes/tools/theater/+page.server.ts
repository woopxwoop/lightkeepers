import type { PageServerLoad } from "./$types";

/** SEO only: the seasons load client-side (`loadTheaterSeasons`). */
export const load: PageServerLoad = async () => {
  return {
    seo: {
      title: "Imaginarium Theater — Lightkeepers",
      description:
        "Check your Imaginarium Theater cast and see every act's enemies, this season and next.",
    },
  };
};
