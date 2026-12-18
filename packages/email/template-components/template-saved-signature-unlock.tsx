import { Plural, Trans } from '@lingui/react/macro';

import { Heading, Img, Section, Text } from '../components';
import { getEmailAssetUrl } from '../utils/asset-url';

export type TemplateSavedSignatureUnlockProps = {
  code: string;
  userName: string;
  expiresInMinutes: number;
  assetBaseUrl?: string;
};

export const TemplateSavedSignatureUnlock = ({
  code,
  userName,
  expiresInMinutes,
  assetBaseUrl = 'http://localhost:3002',
}: TemplateSavedSignatureUnlockProps) => {
  return (
    <div>
      <Img src={getEmailAssetUrl(assetBaseUrl, 'static/document.png')} alt="Document" className="mx-auto h-12 w-12" />

      <Section className="mt-8">
        <Heading className="text-center font-semibold text-foreground text-lg">
          <Trans>Unlock your saved signatures</Trans>
        </Heading>

        <Text className="mt-2 text-center text-foreground">
          <Trans>Hi {userName}, enter this code on the signing page to use your saved signatures on this device.</Trans>
        </Text>

        <Section className="mt-6 rounded-lg bg-muted p-6 text-center">
          <Text className="mb-2 font-medium text-muted-foreground text-sm">
            <Trans>Your verification code:</Trans>
          </Text>
          <Text className="font-bold text-2xl text-foreground tracking-wider">{code}</Text>
        </Section>

        <Text className="mt-4 text-center text-muted-foreground text-sm">
          <Plural
            value={expiresInMinutes}
            one="This code will expire in # minute."
            other="This code will expire in # minutes."
          />
        </Text>

        <Text className="mt-4 text-center text-muted-foreground text-sm">
          <Trans>
            If you didn't request this code, you can safely ignore this email. Nobody can see or change your saved
            signatures without it.
          </Trans>
        </Text>
      </Section>
    </div>
  );
};
