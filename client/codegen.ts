import 'dotenv/config';

import { CodegenConfig } from '@graphql-codegen/cli';
import { GQL_URL } from './src/config';

const config: CodegenConfig = {
  schema: GQL_URL,
  documents: ['src/**/*.{ts,tsx}'],
  generates: {
    './src/__generated__/': {
      preset: 'client',
      plugins: [],
      presetConfig: {
        gqlTagName: 'gql',
      },
      config: {
        // Never emit `any` for custom scalars.
        strictScalars: true,
        defaultScalarType: 'unknown',
        scalars: {
          DateTime: 'string',
          I18NLocaleCode: 'string',
          JSON: 'unknown',
          Upload: 'unknown',
        },
      },
    },
  },
  ignoreNoDocuments: true,
};

export default config;
