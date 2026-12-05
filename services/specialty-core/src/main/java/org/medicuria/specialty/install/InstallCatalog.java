// Generated from the exact E1a registry and E1b2 review index; no runtime grants.
package org.medicuria.specialty.install;
import java.util.*;
final class InstallCatalog {
 static final Map<String,String> CODES=Map.ofEntries(
  Map.entry("M17-P01","OBGYN"),
  Map.entry("M17-P02","PEDIATRICS_NEONATOLOGY"),
  Map.entry("M17-P03","CARDIOLOGY"),
  Map.entry("M17-P04","DENTISTRY"),
  Map.entry("M17-P05","DERMATOLOGY"),
  Map.entry("M17-P06","ENDOCRINOLOGY_CHRONIC"),
  Map.entry("M17-P07","ONCOLOGY"),
  Map.entry("M17-P08","REHABILITATION"),
  Map.entry("M17-P09","OPHTHALMOLOGY"),
  Map.entry("M17-P10","ENT_AUDIOLOGY"),
  Map.entry("M17-P11","NEPHROLOGY_DIALYSIS"),
  Map.entry("M17-P12","PSYCHIATRY"),
  Map.entry("M17-P13","NEUROLOGY"),
  Map.entry("M17-P14","GASTROENTEROLOGY"),
  Map.entry("M17-P15","PULMONOLOGY"),
  Map.entry("M17-P16","UROLOGY"),
  Map.entry("M17-P17","RHEUMATOLOGY"),
  Map.entry("M17-P18","HEMATOLOGY"),
  Map.entry("M17-P19","INFECTIOUS_DISEASE"),
  Map.entry("M17-P20","PALLIATIVE_MEDICINE"));
 static final Set<String> REVIEW_ONLY_DIGESTS=Set.of(
  "273e2f80ad99b3c671e2b7acee33a2d2cc145d209e64d215b5e4d7bf9e8388ab",
  "bbf7ee9ee1658c1eee60f7ce63e448c5d22c0c99a56556c36122c383fc1904e9",
  "b2d25ecdf76e8cb3b4cfae36167c92c52bde6889147e3d0b69338a1e3c3e872e",
  "c62f68e4a22bd75e6d385aa2e2f818e53fb334b4a55827cb15dec0ab3860e452",
  "d968c050c12ac0fe84c87cd9019ab972f878935f72b04b9a6bbda130f903569d",
  "5413891dc04e159b747262f167dacf4851639f351ab08fecbc973f73fce777a9",
  "faab0a20d9d2c6b0e9d629c5d147d25799d970e69c5beb028fa299845c20ac43",
  "57693ebaf551fa50f36ff17802ba38c6522e6a28c75e0396d64adad65ccfaf8a",
  "c44b52feba1f9649b41b1e495fff6ba7da867feaa922f0ef1ad3e6c8618c44f2",
  "81b570fccfcd0e442aa9623eb7685e691e9e9e22bacb4e14458215b1733ee05e",
  "71affc4c1e3b09cfdc7674623d13cbfa2830fd03bd2489d0e30717f7b8d500e7",
  "2ef8468f32841668f10e5af9e76fc03befbf6e2f10d6876c4614ca70d5c2a006",
  "0af92a15f4464492fd759f89ab8d936c0d037d0a71837651117686c5511721ba",
  "934c773035e95fe9b81d69b29639128ff5e85ce7a65cf5adc953c4ce2efaf67c",
  "a3bda49420546acbc31b1b29223ff70c05611263becf735fef6a4005f558562a",
  "85fff4da29f27d369837add30982a31b242279d2e15e47a71e041687f771352e",
  "02f895fe4a4aa486c873b81e609681d3e30e593dec50eb77cb5bb33cfbdbd526",
  "8a5951fbd97cccc51be84102baa8de382720369f95163b91eadefe63312a9bec",
  "6546a84cb86c7f239fc9e7cde0c917fce47538a3fc582787db01817191c3fca1",
  "193a4365e96aad0971d77692c3efee5c5e48e56bd6d0b534552b6c494dea0ae0");
 static final Map<String,String> LEGACY=Map.ofEntries(
  Map.entry("OBGYN","da476271a694cc8e319b8f819d6434f18cd1c5219b59909b9949cc9fe5e77615"),
  Map.entry("PEDIATRICS_NEONATOLOGY","a2f0c729e839d616ada3d71289ad7cbe5cc2b3725d66ceb67d22ac5b36b902a1"),
  Map.entry("CARDIOLOGY","db7f58c7450217a5d37f48ce63af6e38960714453c41533be66d1c34889a04ff"),
  Map.entry("DENTISTRY","395325ac7209e8463c2e98b65019050c138d39843b592b8a169c4768097c6e57"),
  Map.entry("DERMATOLOGY","5b1621cb0489b96cfe20d3a3bd0d4ac9a52e37e9497db15c4c768346165da732"),
  Map.entry("ENDOCRINOLOGY_CHRONIC","eaa8fda9eadb4a0bb16745d97328be67e7f5088748ceeabe169fec29751a449b"),
  Map.entry("ONCOLOGY","3299fb20789f2ba30404f6634ee4e135c96b9cd8bad1285d3633c1878ce23aba"),
  Map.entry("REHABILITATION","8b05f34ae63e2570d27643a9e180888de709af25f79aec714cd0db981a824a94"));
 static boolean matches(String id,String code){return id!=null&&code!=null&&code.equals(CODES.get(id));}
 private InstallCatalog(){}
}
