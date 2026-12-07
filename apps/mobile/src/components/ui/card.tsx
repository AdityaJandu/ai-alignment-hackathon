import { Text, TextClassContext } from '@/components/ui/text';
import { cn } from '@/lib/utils';
import { createContext, useContext } from 'react';
import { View } from 'react-native';

type CardSize = "default" | "sm";

// NativeWind cannot resolve the web card's --card-spacing custom property, so the size is carried in context.
const CardSizeContext = createContext<CardSize>("default");

function Card({
  className,
  size = "default",
  ...props
}: React.ComponentProps<typeof View> &
  React.RefAttributes<View> & { size?: "default" | "sm" }) {
  return (
    <CardSizeContext.Provider value={size}>
      <TextClassContext.Provider value="text-card-foreground">
        <View
          className={cn(
            'bg-card border-border flex flex-col rounded-xl border shadow-sm shadow-black/5',
            size === 'sm' ? 'gap-4 py-4' : 'gap-6 py-6',
            className
          )}
          {...props}
        />
      </TextClassContext.Provider>
    </CardSizeContext.Provider>
  );
}

function CardHeader({ className, ...props }: React.ComponentProps<typeof View> & React.RefAttributes<View>) {
  const size = useContext(CardSizeContext);
  return (
    <View
      className={cn('flex flex-col gap-1.5', size === 'sm' ? 'px-4' : 'px-6', className)}
      {...props}
    />
  );
}

function CardTitle({
  className,
  ref,
  ...props
}: React.ComponentProps<typeof Text> & React.RefAttributes<typeof Text>) {

  return (
    <Text
      ref={ref}
      role="heading"
      aria-level={3}
      className={cn('font-semibold leading-none', className)}
      {...props}
    />
  );
}

function CardDescription({
  className,
  ...props
}: React.ComponentProps<typeof Text> & React.RefAttributes<typeof Text>) {
  return <Text className={cn('text-muted-foreground text-sm', className)} {...props} />;
}

function CardAction({ className, ...props }: React.ComponentProps<typeof View> & React.RefAttributes<View>) {
  return <View className={cn('shrink-0', className)} {...props} />;
}

function CardContent({ className, ...props }: React.ComponentProps<typeof View> & React.RefAttributes<View>) {
  const size = useContext(CardSizeContext);
  return <View className={cn(size === 'sm' ? 'px-4' : 'px-6', className)} {...props} />;
}

function CardFooter({ className, ...props }: React.ComponentProps<typeof View> & React.RefAttributes<View>) {
  const size = useContext(CardSizeContext);
  return (
    <View
      className={cn('flex flex-row items-center', size === 'sm' ? 'px-4' : 'px-6', className)}
      {...props}
    />
  );
}

export { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle };
