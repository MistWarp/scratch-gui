const visibilityOptions = communityText => [
    {value: 'public', label: communityText('Public')},
    {value: 'unlisted', label: communityText('Unlisted')},
    {value: 'private', label: communityText('Private')}
];

export default visibilityOptions;
