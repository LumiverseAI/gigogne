---
access: public
asks:
  Why is my coffee bitter?: machine/grinder.md
  How long before the first cup?: "#cycle"
---
# How it works

Hot water, pushed through ground coffee.

## One cup

From the bean to the cup in 25 seconds.

<!-- @lanes #cycle -->
| step | who | when | summary |
| --- | --- | --- | --- |
| [Grind](machine/grinder.md) | Grinder | 1 | The beans become a powder. |
| Heat | Boiler | 1-2 | The water rises to 93 degrees. |
| Push | Pump | 3 | The water goes through the coffee at 9 bars. |

<!-- @plain for=drinker -->
## Choose your cup

Small and thick: a wide, thin one cools the coffee before you drink it.

<!-- @setting least=6 best=9 most=12 unit=bar access=public -->
## The pressure

Under 8 bars the coffee is thin. Over 10 it is bitter.
