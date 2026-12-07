/*
 * The ASME B31 numbers Manifold checks, as one object. The ASME B31 Study Guide owns them:
 * this is an exact copy of its docs/data/b31-rules.json
 * (https://github.com/ArefAbdala/ASME-B31/blob/main/docs/data/b31-rules.json), which also
 * shows each number on its "Practice in Manifold" page with its paragraph and edition.
 * Change a number there first, then here: CI runs scripts/check-b31-guide.js, which fails
 * when the two differ. components.js, network.js and codes.js read their B31 numbers
 * from here, and tests/b31data.test.js checks the missions use them too.
 */
(function (root) {
  'use strict';

  var DATA = /* b31-rules.json */ {
    "about": "Numbers from ASME B31 that Manifold checks. The ASME B31 Study Guide owns this file; Manifold keeps an identical copy in src/b31-data.js and its CI checks that they match.",
    "b31_8": {
      "edition": "2016",
      "design_factor_F": { "para": "Table 841.1.6-1", "values": { "1-1": 0.8, "1-2": 0.72, "2": 0.6, "3": 0.5, "4": 0.4 } },
      "temperature_factor_T": { "para": "Table 841.1.8-1", "degF": [250, 300, 350, 400, 450], "T": [1, 0.967, 0.933, 0.9, 0.867] },
      "overpressure_buildup": { "para": "845.4.1", "above_72pct_smys_x_maop": 1.04, "at_or_below_72pct_smys_x_maop": 1.1, "at_or_below_72pct_hoop_pct_smys": 75 },
      "strength_test": { "para": "Table 841.3.2-1", "min_x_mop_class_1_2": 1.25, "min_x_mop_class_3_4": 1.5, "air_max_x_design_class_2": 1.25, "hold_h": 2, "hold_para": "841.3.2(d)" }
    },
    "b31_3": {
      "edition": "2020",
      "pneumatic_test": { "para": "345.5.4", "min_x_design": 1.1, "max_x_design": 1.33 },
      "hold": { "para": "345.2.2(a)", "min_minutes": 10 },
      "relief_set": { "para": "345.5.2", "margin_psi": 50, "margin_fraction_of_tp": 0.1 }
    },
    "line_pipe_smys_psi": { "source": "API 5L", "B": 35000, "X42": 42000, "X52": 52000, "X60": 60000, "X70": 70000 }
  } /* end b31-rules.json */;

  if (typeof module !== 'undefined' && module.exports) module.exports = DATA;
  else root.GSB31 = DATA;
})(this);
