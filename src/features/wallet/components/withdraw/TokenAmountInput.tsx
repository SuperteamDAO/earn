import { ChevronDown } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useTokenByMintAddress } from '@/constants/tokenList';

import type { TokenAsset } from '../../types/TokenAsset';
import { normalizeAmountInput } from '../../utils/withdrawFormSchema';

interface TokenAmountInputProps {
  tokens: TokenAsset[];
  selectedToken?: TokenAsset;
  onTokenChange: (value: string) => void;
  amount: string;
  onAmountChange: (value: string) => void;
  className?: string;
}

export const TokenAmountInput = ({
  tokens,
  selectedToken,
  onTokenChange,
  amount,
  onAmountChange,
  className,
}: TokenAmountInputProps) => {
  const tokenMetadata = useTokenByMintAddress(selectedToken?.tokenAddress);

  const clampToDecimals = (value: string, maxDecimals: number): string => {
    if (!value) return value;
    const dotIndex = value.indexOf('.');
    if (dotIndex === -1) return value;
    const whole = value.slice(0, dotIndex);
    const frac = value.slice(dotIndex + 1);
    if (frac.length <= maxDecimals) return value;
    return `${whole}.${frac.slice(0, maxDecimals)}`;
  };

  const getMaxDecimals = (): number => {
    return tokenMetadata?.decimals ?? 9;
  };

  // Number#toString uses exponent notation below 1e-6, which the amount pattern rejects.
  // Prefer truncation over toFixed rounding so MAX never exceeds the on-chain balance
  // (e.g. 1.6e-9 with a 9-decimal fallback becomes 0.000000001, not 0.000000002).
  const toDecimalString = (value: number, maxDecimals: number): string => {
    if (!Number.isFinite(value) || value <= 0) return '0';

    let plain = value.toString();
    if (/e/i.test(plain)) {
      plain = value.toFixed(maxDecimals);
      if (Number(plain) > value) {
        const factor = 10 ** maxDecimals;
        const floored = Math.floor(value * factor + Number.EPSILON) / factor;
        plain = floored.toFixed(maxDecimals);
      }
      plain = plain.replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
    }

    return clampToDecimals(plain, maxDecimals);
  };

  const handleMaxClick = () => {
    if (selectedToken) {
      onAmountChange(toDecimalString(selectedToken.amount, getMaxDecimals()));
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      handleMaxClick();
    }
  };

  return (
    <>
      <div className={`border-input flex rounded-md border ${className}`}>
        <Select
          onValueChange={onTokenChange}
          value={selectedToken?.tokenAddress}
        >
          <SelectTrigger className="bg-background w-[140px] rounded-r-none border-0 border-r">
            <SelectValue>
              {selectedToken && (
                <div className="flex items-center gap-2">
                  <img
                    src={selectedToken.tokenImg || undefined}
                    alt={selectedToken.tokenSymbol}
                    className="h-5 w-5 rounded-full"
                  />
                  <span>{selectedToken.tokenSymbol}</span>
                  <ChevronDown className="h-4 w-4 opacity-50" />
                </div>
              )}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {tokens.map((token) => (
              <SelectItem key={token.tokenAddress} value={token.tokenAddress}>
                <div className="flex items-center gap-2">
                  <img
                    src={token.tokenImg}
                    alt={token.tokenSymbol}
                    className="h-5 w-5 rounded-full"
                  />
                  <span>{token.tokenSymbol}</span>
                </div>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Button
          size="sm"
          className="my-auto ml-2 h-auto bg-gray-400 px-1.5 py-0.5 text-[10px] hover:bg-gray-500"
          onClick={handleMaxClick}
          onKeyDown={handleKeyDown}
          disabled={!selectedToken}
          tabIndex={0}
          aria-label="Set maximum amount"
          type="button"
        >
          MAX
        </Button>

        <Input
          value={amount}
          onChange={(e) => {
            // Plain decimals pass through. en-US grouped pastes like '1,234.56'
            // become '1234.56'. Ambiguous commas ('1,5') are rejected, not
            // stripped — on a comma-decimal keypad that would mean 1.5, not 15.
            const normalized = normalizeAmountInput(e.target.value);
            if (normalized === null) return;
            onAmountChange(clampToDecimals(normalized, getMaxDecimals()));
          }}
          className="rounded-l-none border-0 pr-4 text-right focus-visible:ring-transparent"
          placeholder="0.00"
          inputMode="decimal"
          min="0"
        />
      </div>
    </>
  );
};
