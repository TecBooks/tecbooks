import React from 'react'
import StyledWrapper from './StyledWrapper'

function BasicInput({ func, value, name }) {

    const callbackSecurity = (e) => {
        const newValue = e.target.value
        // Match by prefix, not exact string: InputSection passes decorated
        // labels ("Discount Rate (%)", "Salvage Value in 2035"), so an exact
        // switch missed those two and they couldn't be edited.
        if (name === 'Project') {
            func(newValue.trim());
        } else if (name.startsWith('Lifetime')) {
            if (newValue === '') {
                func(''); // keep input empty temporarily
                return;
            }
            const parsedInt = parseInt(newValue, 10);
            if (isNaN(parsedInt)) func(0);
            else if (parsedInt >= 20) func(20);
            else func(parsedInt);
        } else if (name.startsWith('Initial Investment')) {
            const parsedInt = parseInt(newValue, 10);
            func(isNaN(parsedInt) ? 0 : parsedInt);
        } else if (name.startsWith('Discount Rate')) {
            const parsedFloat = parseFloat(newValue);
            func(isNaN(parsedFloat) ? 0 : parsedFloat);
        } else if (name.startsWith('Salvage Value')) {
            const parsedInt = parseInt(newValue, 10);
            func(isNaN(parsedInt) ? 0 : parsedInt);
        } else {
            console.warn(`Unhandled input name: ${name}`)
        }
    }

  return (
    <StyledWrapper style={{ flexBasis: '25%' }}>
        <p className="input-container" style={{ width: '100%', textAlign: 'left', height: '80%' }} >
            <input type="text" value={value} name={name} className="input-field" 
                onChange={callbackSecurity} style={{ width: '99%', padding: '0.15rem 0 0.15rem 4px' }} />
        </p>
    </StyledWrapper>
  )
}

export default BasicInput