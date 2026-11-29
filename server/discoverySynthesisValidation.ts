type JsonRecord = Record<string, unknown>;
const record = (v: unknown): v is JsonRecord => !!v && typeof v === "object" && !Array.isArray(v);
const text = (v: unknown): v is string => typeof v === "string" && !!v.trim();
const groups = ["businessInformation","founderInformation","audienceIntelligence","marketingIntelligence","brandVoice","contentIntelligence"];
const socialFields = ["publicProfileName","profileBiography","writingVoice","communicationStyle","personality","personalExperiences","areasOfExpertise","audiencePositioning","contentTopics","contentFormats","storytellingPatterns","recurringMessages","educationalThemes","contentFrameworks","callsToAction","productsMentioned","audienceInteractionPatterns"];
const confidence = new Set(["verified_from_source","strongly_supported","ai_inferred"]);
function field(v: unknown): boolean {
  return record(v) && confidence.has(String(v.confidence)) && typeof v.explicit === "boolean" &&
    (text(v.value) || (Array.isArray(v.value) && v.value.length > 0 && v.value.every(text)));
}
/** Drop unusable source sections instead of mistaking an empty JSON response for successful analysis. */
export function validateDiscoverySynthesis(raw: unknown, website: boolean, social: boolean): { data: JsonRecord | null; incomplete: boolean } {
  const data: JsonRecord = {};
  if (record(raw)) {
    if (website && record(raw.website)) {
      const w: JsonRecord = {};
      for (const key of groups) {
        const group = raw.website[key];
        if (!record(group)) continue;
        const fields = Object.fromEntries(Object.entries(group).filter(([k,v]) => !["__proto__","constructor","prototype"].includes(k) && field(v)));
        if (Object.keys(fields).length) w[key] = fields;
      }
      if (Array.isArray(raw.website.productsAndServices)) {
        const products = raw.website.productsAndServices.filter(p => record(p) && text(p.name) && confidence.has(String(p.confidence)) && typeof p.explicit === "boolean");
        if (products.length) w.productsAndServices = products;
      }
      if (Object.keys(w).length) data.website = w;
    }
    if (social && record(raw.social)) {
      const fields = Object.fromEntries(socialFields.filter(k => field((raw.social as JsonRecord)[k])).map(k => [k,(raw.social as JsonRecord)[k]]));
      if (Object.keys(fields).length) data.social = fields;
    }
  }
  return { data: Object.keys(data).length ? data : null, incomplete: (website && !data.website) || (social && !data.social) };
}
