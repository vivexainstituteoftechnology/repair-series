const { withProjectBuildGradle } = require("@expo/config-plugins");

const FIREBASE_BOM_VERSION = "33.16.0";
const MARKER = "// withFirebaseBomFix: pin firebase-bom for Kotlin 2.2 compatibility";

const INJECTION_BLOCK = `
  ${MARKER}
  configurations.all {
    resolutionStrategy {
      eachDependency { details ->
        if (details.requested.group == 'com.google.firebase' && details.requested.name == 'firebase-bom') {
          details.useVersion '${FIREBASE_BOM_VERSION}'
          details.because 'Prevent firebase-auth 25.0.0 (Kotlin 2.4.0 metadata) mismatch with Kotlin 2.2.10'
        }
      }
      force 'com.google.firebase:firebase-bom:${FIREBASE_BOM_VERSION}'
    }
  }`;

/**
 * Forces com.google.firebase:firebase-bom to 33.16.0 in the generated
 * android/build.gradle during `expo prebuild` / EAS Build so RNFB Auth
 * resolves firebase-auth 23.2.1 (Kotlin 2.0/2.1 metadata) instead of
 * firebase-auth 25.0.0 (Kotlin 2.4.0 metadata).
 */
module.exports = function withFirebaseBomFix(config) {
  return withProjectBuildGradle(config, (cfg) => {
    let contents = cfg.modResults.contents;
    if (contents.includes(MARKER)) {
      return cfg;
    }

    const allProjectsRe = /allprojects\s*\{/;
    if (allProjectsRe.test(contents)) {
      contents = contents.replace(allProjectsRe, (match) => `${match}${INJECTION_BLOCK}`);
    } else {
      contents = `${contents}\nallprojects {${INJECTION_BLOCK}\n}\n`;
    }

    cfg.modResults.contents = contents;
    return cfg;
  });
};
